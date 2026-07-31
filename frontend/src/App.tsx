import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import QrScanner from "qr-scanner";
import { ApiClientError, apiFetch, readWalletPassBlob, testBackendConnection } from "./lib/apiClient";
import { ClientConfig, loadClientConfig, maskApiKey, saveClientConfig } from "./lib/config";

const imageCompressionQuality = 0.9;
const logoMaxDimension = 1200;
const stripMaxDimension = 2000;

const barcodeFormats = [
  { label: "QR Code", value: "PKBarcodeFormatQR" },
  { label: "Code 128", value: "PKBarcodeFormatCode128" },
  { label: "PDF417", value: "PKBarcodeFormatPDF417" },
  { label: "Aztec", value: "PKBarcodeFormatAztec" }
];

const isProductionBuild = (import.meta as ImportMeta & { env?: { PROD?: boolean } }).env?.PROD === true;

type ScannedConfig = {
  backendBaseUrl: string;
  apiKey: string;
};

type CameraScannerTarget = "barcode" | "config";

export function App() {
  const [clientConfig, setClientConfig] = useState<ClientConfig>(() => loadClientConfig());
  const [draftConfig, setDraftConfig] = useState<ClientConfig>(() => loadClientConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("");
  const [testingConnection, setTestingConnection] = useState(false);
  const [downloadingDemoPass, setDownloadingDemoPass] = useState(false);
  const [pendingScannedConfig, setPendingScannedConfig] = useState<ScannedConfig | null>(null);
  const [configScanStatus, setConfigScanStatus] = useState("");
  const [configScanStatusKind, setConfigScanStatusKind] = useState<"success" | "error">("success");
  const [cameraScannerTarget, setCameraScannerTarget] = useState<CameraScannerTarget | null>(null);
  const [cameraScannerStatus, setCameraScannerStatus] = useState("");
  const cameraScannerVideoRef = useRef<HTMLVideoElement | null>(null);
  const [logoImage, setLogoImage] = useState<File | null>(null);
  const [stripImage, setStripImage] = useState<File | null>(null);
  const [cardName, setCardName] = useState("");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [displayMemberId, setDisplayMemberId] = useState("");
  const [barcodeFormat, setBarcodeFormat] = useState(barcodeFormats[0].value);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imageProcessingCount, setImageProcessingCount] = useState(0);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState("");
  const [stripPreviewUrl, setStripPreviewUrl] = useState("");

  const isProcessingImages = imageProcessingCount > 0;
  const canSubmit = useMemo(
    () => Boolean(cardName.trim() && barcodeValue.trim() && !isSubmitting && !isProcessingImages),
    [cardName, barcodeValue, isSubmitting, isProcessingImages]
  );
  const selectedBarcodeFormat = barcodeFormats.find((format) => format.value === barcodeFormat)?.label ?? "QR Code";
  const displayValue = displayMemberId.trim() || barcodeValue.trim() || "Member detail";
  const apiKeyLoaded = Boolean(clientConfig.apiKey.trim());
  const maskedApiKey = maskApiKey(clientConfig.apiKey);
  const settingsNeedAttention = isProductionBuild && (!clientConfig.backendBaseUrl.trim() || !clientConfig.apiKey.trim());

  useEffect(() => {
    if (!logoImage) {
      setLogoPreviewUrl("");
      return;
    }

    const nextPreviewUrl = URL.createObjectURL(logoImage);
    setLogoPreviewUrl(nextPreviewUrl);

    return () => URL.revokeObjectURL(nextPreviewUrl);
  }, [logoImage]);

  useEffect(() => {
    if (!stripImage) {
      setStripPreviewUrl("");
      return;
    }

    const nextPreviewUrl = URL.createObjectURL(stripImage);
    setStripPreviewUrl(nextPreviewUrl);

    return () => URL.revokeObjectURL(nextPreviewUrl);
  }, [stripImage]);

  useEffect(() => {
    if (!settingsOpen) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSettingsOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [settingsOpen]);

  useEffect(() => {
    if (!cameraScannerTarget) return;

    const target = cameraScannerTarget;
    const video = cameraScannerVideoRef.current;
    if (!video) return;
    const videoElement = video;

    let scanner: QrScanner | null = null;
    let stopped = false;
    setCameraScannerStatus("Starting camera...");

    async function startScanner() {
      if (!window.isSecureContext) {
        setCameraScannerStatus("Camera requires HTTPS or localhost.");
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraScannerStatus("This browser does not expose camera access to the page.");
        return;
      }

      const hasCamera = await QrScanner.hasCamera();
      if (!hasCamera) {
        setCameraScannerStatus("No camera was found on this device.");
        return;
      }

      scanner = new QrScanner(
        videoElement,
        (scanResult: QrScanner.ScanResult) => {
          if (stopped) return;
          handleCameraQrResult(target, scanResult.data);
        },
        {
          preferredCamera: "environment",
          highlightScanRegion: true,
          highlightCodeOutline: true,
          returnDetailedScanResult: true
        }
      );

      await scanner.start();
      if (!stopped) setCameraScannerStatus("Point the camera at a QR code.");
    }

    startScanner().catch((scannerError) => {
      if (!stopped) setCameraScannerStatus(getCameraScannerErrorMessage(scannerError));
    });

    return () => {
      stopped = true;
      scanner?.destroy();
    };
  }, [cameraScannerTarget]);

  function updateBackendBaseUrl(backendBaseUrl: string) {
    const nextConfig = {
      ...clientConfig,
      backendBaseUrl
    };
    setDraftConfig(nextConfig);
    setClientConfig(nextConfig);
    saveClientConfig(nextConfig);
    setConnectionStatus("");
  }

  function updateRuntimeApiKey(apiKey: string) {
    const nextConfig = {
      ...clientConfig,
      apiKey
    };
    setDraftConfig(nextConfig);
    setClientConfig(nextConfig);
    setConnectionStatus("");
    setConfigScanStatus("");
    setConfigScanStatusKind("success");
  }

  function handleClearApiKey() {
    updateRuntimeApiKey("");
  }

  function openCameraScanner(target: CameraScannerTarget) {
    setCameraScannerStatus("");
    setCameraScannerTarget(target);
  }

  function closeCameraScanner() {
    setCameraScannerTarget(null);
    setCameraScannerStatus("");
  }

  function handleCameraQrResult(target: CameraScannerTarget, rawValue: string) {
    const normalizedValue = rawValue.trim();
    if (!normalizedValue) return;

    closeCameraScanner();

    if (target === "barcode") {
      setError("");
      setSuccess("");
      setBarcodeValue(normalizedValue);
      setBarcodeFormat("PKBarcodeFormatQR");
      return;
    }

    const parsedConfig = parseScannedConfig(normalizedValue);
    if (!parsedConfig.backendBaseUrl && !parsedConfig.apiKey) {
      setConfigScanStatus("Config QR did not contain backendBaseUrl or apiKey.");
      setConfigScanStatusKind("error");
      setPendingScannedConfig(null);
      return;
    }

    setPendingScannedConfig(parsedConfig);
    setConfigScanStatus("Config QR scanned. Confirm to load it for this session.");
    setConfigScanStatusKind("success");
  }

  function confirmScannedConfig() {
    if (!pendingScannedConfig) return;

    const nextConfig = {
      backendBaseUrl: pendingScannedConfig.backendBaseUrl || clientConfig.backendBaseUrl,
      apiKey: pendingScannedConfig.apiKey || clientConfig.apiKey
    };

    setDraftConfig(nextConfig);
    setClientConfig(nextConfig);
    saveClientConfig(nextConfig);
    setPendingScannedConfig(null);
    setConfigScanStatus("Config applied. API key is loaded only for this session.");
    setConfigScanStatusKind("success");
    setConnectionStatus("");
  }

  async function handleTestConnection() {
    setTestingConnection(true);
    setConnectionStatus("");

    try {
      const result = await testBackendConnection(clientConfig);
      setConnectionStatus(result);
    } catch (connectionError) {
      setConnectionStatus(getConnectionErrorMessage(connectionError));
    } finally {
      setTestingConnection(false);
    }
  }

  async function handleDownloadDemoPass() {
    setDownloadingDemoPass(true);
    setConnectionStatus("");

    try {
      const response = await apiFetch(clientConfig, "/demo.pkpass");

      if (!response.ok) {
        setConnectionStatus(await readError(response, clientConfig.apiKey));
        return;
      }

      const passBlob = await readWalletPassBlob(response);
      triggerDownload(passBlob, "demo.pkpass");
    } catch (downloadError) {
      setConnectionStatus(getSubmitErrorMessage(downloadError, "Could not download the demo pass. Check that the backend is running."));
    } finally {
      setDownloadingDemoPass(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const formData = new FormData();
    if (logoImage) {
      formData.append("logoImage", logoImage);
    }
    if (stripImage) {
      formData.append("stripImage", stripImage);
    }
    formData.append("cardName", cardName);
    formData.append("barcodeValue", barcodeValue);
    formData.append("displayMemberId", displayMemberId);
    formData.append("barcodeFormat", barcodeFormat);

    setIsSubmitting(true);
    try {
      const response = await apiFetch(clientConfig, "/api/create-pass", {
        method: "POST",
        body: formData
      });

      if (!response.ok) {
        setError(await readError(response, clientConfig.apiKey));
        return;
      }

      const passBlob = await readWalletPassBlob(response);
      triggerDownload(passBlob, "card.pkpass");
      setSuccess("Pass created. Check your downloads for card.pkpass.");
    } catch (submitError) {
      setError(getSubmitErrorMessage(submitError, "Could not create the pass. Check that the backend is running."));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace" aria-labelledby="page-title">
        <header className="page-header">
          <div className="brand-lockup">
            <div>
              <p className="eyebrow">Wallet Pass Generator</p>
              <h1 id="page-title">PassPocket</h1>
              <p className="page-intro">
                Convert membership card details into a signed Apple Wallet pass with a focused, reviewable workflow.
              </p>
            </div>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className={settingsNeedAttention ? "icon-button settings-trigger needs-attention" : "icon-button settings-trigger"}
              aria-label={settingsNeedAttention ? "Open settings. Backend configuration required." : "Open settings"}
              title={settingsNeedAttention ? "Backend configuration required" : "Open settings"}
              onClick={() => setSettingsOpen(true)}
            >
              <span aria-hidden="true">⚙</span>
            </button>
          </div>
        </header>

        <div className="product-grid">
          <form className="pass-form panel" onSubmit={handleSubmit}>
            <div className="panel-header">
              <div>
                <p className="section-kicker">Pass details</p>
                <h2>Create a new Wallet pass</h2>
              </div>
            </div>

            <div className="upload-grid">
              <label className="upload-zone">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    void handleImageSelection(event.currentTarget.files?.[0] ?? null, {
                      label: "Logo image",
                      maxDimension: logoMaxDimension,
                      setImage: setLogoImage,
                      setError,
                      setSuccess,
                      setImageProcessingCount,
                      resetInput: () => {
                        event.currentTarget.value = "";
                      }
                    });
                  }}
                />
                <span className="upload-icon" aria-hidden="true">
                  ↑
                </span>
                <span className="field-label">Logo image</span>
                <span className="field-help">
                  Header image beside the title.
                </span>
                <span className={logoImage ? "upload-status selected" : "upload-status"}>
                  {logoImage ? logoImage.name : "No file selected"}
                </span>
              </label>

              <label className="upload-zone">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    void handleImageSelection(event.currentTarget.files?.[0] ?? null, {
                      label: "Background image",
                      maxDimension: stripMaxDimension,
                      setImage: setStripImage,
                      setError,
                      setSuccess,
                      setImageProcessingCount,
                      resetInput: () => {
                        event.currentTarget.value = "";
                      }
                    });
                  }}
                />
                <span className="upload-icon" aria-hidden="true">
                  ↑
                </span>
                <span className="field-label">Background image</span>
                <span className="field-help">
                  Wide strip behind the card text.
                </span>
                <span className={stripImage ? "upload-status selected" : "upload-status"}>
                  {stripImage ? stripImage.name : "No file selected"}
                </span>
              </label>
            </div>

            <div className="field-grid">
              <label className="field">
                <span className="field-label">
                  Card name <span className="required-marker" aria-hidden="true">*</span>
                </span>
                <input
                  required
                  maxLength={120}
                  type="text"
                  value={cardName}
                  onChange={(event) => setCardName(event.currentTarget.value)}
                  placeholder="Library Card"
                />
              </label>

              <label className="field">
                <span className="field-label">
                  Barcode value <span className="required-marker" aria-hidden="true">*</span>
                </span>
                <span className="input-with-action">
                  <input
                    required
                    maxLength={120}
                    type="text"
                    value={barcodeValue}
                    onChange={(event) => setBarcodeValue(event.currentTarget.value)}
                    placeholder="Enter barcode value"
                  />
                  <button
                    className="input-action-button"
                    type="button"
                    aria-label="Scan QR with camera"
                    title="Scan QR with camera"
                    onClick={() => openCameraScanner("barcode")}
                  >
                    Scan
                  </button>
                </span>
                <span className="field-help">This is encoded into the Wallet barcode.</span>
              </label>

              <label className="field">
                <span className="field-label">Member ID display</span>
                <input
                  maxLength={120}
                  type="text"
                  value={displayMemberId}
                  onChange={(event) => setDisplayMemberId(event.currentTarget.value)}
                  placeholder="Gold member"
                />
                <span className="field-help">Optional. If blank, the barcode value is shown.</span>
              </label>

              <label className="field">
                <span className="field-label">Barcode format</span>
                <select value={barcodeFormat} onChange={(event) => setBarcodeFormat(event.currentTarget.value)}>
                  {barcodeFormats.map((format) => (
                    <option key={format.value} value={format.value}>
                      {format.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {error ? (
              <p className="notice notice-error" role="alert">
                {error}
              </p>
            ) : null}
            {success ? (
              <p className="notice notice-success" role="status">
                {success}
              </p>
            ) : null}

            <div className="form-footer">
              <p className="submit-hint">
                {isProcessingImages
                  ? "Processing selected images."
                  : !canSubmit && !isSubmitting
                    ? "Add a card name and barcode value to continue."
                    : "Pass output downloads as card.pkpass."}
              </p>
              <button className="primary-button" type="submit" disabled={!canSubmit}>
                {isSubmitting ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    Creating pass
                  </>
                ) : (
                  "Create pass"
                )}
              </button>
            </div>
          </form>

          <aside className="preview-stack" aria-label="Pass preview">
            <section className="wallet-preview panel">
              <div className="panel-header compact">
                <div>
                  <p className="section-kicker">Live preview</p>
                  <h2>Wallet card</h2>
                </div>
              </div>

              <div className="wallet-device-frame">
                <div className="wallet-pass-card">
                  <div className="wallet-pass-header">
                    {logoPreviewUrl ? (
                      <div className="wallet-pass-logo" aria-hidden="true">
                        <img src={logoPreviewUrl} alt="" />
                      </div>
                    ) : null}
                    <strong>{cardName.trim() || "Card name"}</strong>
                  </div>

                  <div className="wallet-strip">
                    {stripPreviewUrl ? (
                      <img src={stripPreviewUrl} alt="Selected membership card background preview" />
                    ) : null}

                    <div className="wallet-primary-field">
                      <strong>{cardName.trim() || "Card name"}</strong>
                    </div>
                  </div>

                  <div className="wallet-secondary-field">
                    <span>MEMBER ID</span>
                    <strong>{displayValue}</strong>
                  </div>

                  <div className="wallet-barcode-zone">
                    <WalletBarcode format={barcodeFormat} />
                  </div>
                </div>
              </div>

              <dl className="preview-meta">
                <div>
                  <dt>Barcode</dt>
                  <dd>{barcodeValue.trim() || "Waiting for value"}</dd>
                </div>
                <div>
                  <dt>Format</dt>
                  <dd>{selectedBarcodeFormat}</dd>
                </div>
                {logoImage ? (
                  <div>
                    <dt>Logo</dt>
                    <dd>{logoImage.name}</dd>
                  </div>
                ) : null}
                {stripImage ? (
                  <div>
                    <dt>Background</dt>
                    <dd>{stripImage.name}</dd>
                  </div>
                ) : null}
              </dl>
            </section>
          </aside>
        </div>
      </section>

      <footer className="app-footer">
        <span>Bluefissure ♥ Codex</span>
        <a href="https://github.com/Bluefissure/PassPocket" target="_blank" rel="noreferrer">
          Bluefissure/PassPocket
        </a>
      </footer>

      {settingsOpen ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={() => setSettingsOpen(false)}>
          <section
            className="settings-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div>
                <p className="section-kicker">Settings</p>
                <h2 id="settings-title">Backend connection</h2>
              </div>
              <button type="button" className="close-button" aria-label="Close settings" onClick={() => setSettingsOpen(false)}>
                ×
              </button>
            </header>

            <div className="settings-grid">
              <label className="field">
                <span className="field-label">Backend Base URL</span>
                <input
                  type="url"
                  value={draftConfig.backendBaseUrl}
                  onChange={(event) => updateBackendBaseUrl(event.currentTarget.value)}
                  placeholder="https://api.example.com"
                />
                <span className="field-help">Saved to this browser.</span>
              </label>

              <div className="field">
                <span className="field-label">API Key / Bearer Token</span>
                <span className="input-with-action">
                  <input
                    type="password"
                    value={draftConfig.apiKey}
                    onChange={(event) => updateRuntimeApiKey(event.currentTarget.value)}
                    placeholder="Paste backend API key"
                    autoComplete="off"
                  />
                  <button
                    className="input-action-button"
                    type="button"
                    aria-label="Scan config QR"
                    title="Scan config QR"
                    onClick={() => openCameraScanner("config")}
                  >
                    Scan
                  </button>
                </span>
                <span className="field-help">Not saved. It is cleared when the page reloads.</span>
              </div>
            </div>

            {apiKeyLoaded ? (
              <div className="auth-status-row">
                <div>
                  <span className="auth-status loaded">API key loaded for this session</span>
                  <span className="masked-token">{maskedApiKey}</span>
                </div>
                <button className="secondary-action compact-action" type="button" onClick={handleClearApiKey}>
                  Clear API Key
                </button>
              </div>
            ) : null}

            {configScanStatus ? (
              <div className="settings-status-row">
                <p className={configScanStatusKind === "success" ? "notice notice-success" : "notice notice-error"}>
                  {configScanStatus}
                </p>
              </div>
            ) : null}

            {pendingScannedConfig ? (
              <div className="scanned-config">
                <dl>
                  <div>
                    <dt>Backend Base URL</dt>
                    <dd>{pendingScannedConfig.backendBaseUrl || "No change"}</dd>
                  </div>
                  <div>
                    <dt>API Key</dt>
                    <dd>{pendingScannedConfig.apiKey ? maskApiKey(pendingScannedConfig.apiKey) : "No API key found"}</dd>
                  </div>
                </dl>
                <button className="primary-button" type="button" onClick={confirmScannedConfig}>
                  Confirm config
                </button>
              </div>
            ) : null}

            <div className="settings-footer-actions">
              <div className="settings-button-row">
                <button className="secondary-action modal-link" type="button" onClick={handleDownloadDemoPass} disabled={downloadingDemoPass}>
                  {downloadingDemoPass ? "Downloading..." : "Download demo pass"}
                </button>
                <button className="primary-button" type="button" onClick={handleTestConnection} disabled={testingConnection}>
                  {testingConnection ? "Testing..." : "Test connection"}
                </button>
              </div>
              {connectionStatus ? (
                <p className={connectionStatus.includes("passed") ? "notice notice-success" : "notice notice-error"}>
                  {connectionStatus}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {cameraScannerTarget ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={closeCameraScanner}>
          <section
            className="camera-scanner-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="camera-scanner-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header className="modal-header">
              <div>
                <p className="section-kicker">Scanner</p>
                <h2 id="camera-scanner-title">
                  {cameraScannerTarget === "config" ? "Scan Config QR" : "Scan Barcode QR"}
                </h2>
              </div>
              <button type="button" className="close-button" aria-label="Close scanner" onClick={closeCameraScanner}>
                ×
              </button>
            </header>
            <div className="camera-scanner-frame">
              <video ref={cameraScannerVideoRef} muted playsInline />
            </div>
            <p className="field-help">{cameraScannerStatus}</p>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function WalletBarcode({ format }: { format: string }) {
  if (format === "PKBarcodeFormatQR" || format === "PKBarcodeFormatAztec") {
    return (
      <div className="barcode-preview square-code" aria-label={`${format === "PKBarcodeFormatQR" ? "QR" : "Aztec"} barcode placeholder`}>
        <span className="finder top-left" />
        <span className="finder top-right" />
        <span className="finder bottom-left" />
        {Array.from({ length: 121 }, (_, index) => {
          const row = Math.floor(index / 11);
          const column = index % 11;
          const inFinder =
            (row < 4 && column < 4) ||
            (row < 4 && column > 6) ||
            (row > 6 && column < 4);
          const filled = !inFinder && (row * 3 + column * 5 + row * column) % 7 < 3;
          return <span key={index} className={filled ? "module filled" : "module"} />;
        })}
      </div>
    );
  }

  if (format === "PKBarcodeFormatPDF417") {
    return (
      <div className="barcode-preview pdf417-code" aria-label="PDF417 barcode placeholder">
        {Array.from({ length: 72 }, (_, index) => (
          <span key={index} className={(index * 3) % 7 < 4 ? "filled" : ""} />
        ))}
      </div>
    );
  }

  return (
    <div className="barcode-preview linear-code" aria-label="Linear barcode placeholder">
      {Array.from({ length: 46 }, (_, index) => (
        <span key={index} style={{ width: `${((index * 5) % 4) + 2}px` }} />
      ))}
    </div>
  );
}

type ImageSelectionOptions = {
  label: string;
  maxDimension: number;
  setImage: (file: File | null) => void;
  setError: (message: string) => void;
  setSuccess: (message: string) => void;
  setImageProcessingCount: (update: (count: number) => number) => void;
  resetInput: () => void;
};

async function handleImageSelection(file: File | null, options: ImageSelectionOptions): Promise<void> {
  options.setImage(null);
  options.setError("");
  options.setSuccess("");

  if (!file) {
    return;
  }

  if (!file.type.startsWith("image/")) {
    options.resetInput();
    options.setError(`${options.label} must be an image file.`);
    return;
  }

  try {
    options.setImageProcessingCount((count) => count + 1);
    options.setImage(await compressImage(file, options.maxDimension));
  } catch {
    options.resetInput();
    options.setError(`${options.label} could not be processed.`);
  } finally {
    options.setImageProcessingCount((count) => Math.max(0, count - 1));
  }
}

async function compressImage(file: File, maxDimension: number): Promise<File> {
  const image = await decodeImage(file);

  try {
    const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const targetWidth = Math.max(1, Math.round(image.width * scale));
    const targetHeight = Math.max(1, Math.round(image.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    const blob = await canvasToBlob(canvas, "image/webp", imageCompressionQuality);
    if (!blob || blob.size >= file.size) return file;

    return new File([blob], withImageExtension(file.name, "webp"), {
      type: blob.type,
      lastModified: file.lastModified
    });
  } finally {
    if ("close" in image) image.close();
  }
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall back to HTMLImageElement decoding below.
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

function withImageExtension(fileName: string, extension: string): string {
  const baseName = fileName.replace(/\.[^.]+$/, "");
  return `${baseName || "image"}.${extension}`;
}

function getConnectionErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return "Backend unreachable";
}

function getSubmitErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  return fallback;
}

function getCameraScannerErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera permission was denied. Allow camera access for this site and try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is already in use by another app or browser tab.";
    }
    if (error.name === "OverconstrainedError" || error.name === "ConstraintNotSatisfiedError") {
      return "The requested camera is not available. Try again or use another browser.";
    }
  }

  return "Could not start the camera. Check browser camera permissions.";
}

async function readError(response: Response, apiKey: string): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    return redactApiKey(payload.error ?? "The server rejected the request.", apiKey);
  } catch {
    return "The server rejected the request.";
  }
}

function parseScannedConfig(rawValue: string): ScannedConfig {
  const trimmedValue = rawValue.trim();

  try {
    const payload = JSON.parse(trimmedValue) as Record<string, unknown>;
    return {
      backendBaseUrl: getStringValue(payload, ["backendBaseUrl", "backendUrl", "baseUrl", "url"]),
      apiKey: getStringValue(payload, ["apiKey", "bearerToken", "token"])
    };
  } catch {
    // Fall through to URL and key/value formats.
  }

  try {
    const url = new URL(trimmedValue);
    return {
      backendBaseUrl: url.searchParams.get("backendBaseUrl")?.trim() ?? url.searchParams.get("backendUrl")?.trim() ?? "",
      apiKey: url.searchParams.get("apiKey")?.trim() ?? url.searchParams.get("bearerToken")?.trim() ?? url.searchParams.get("token")?.trim() ?? ""
    };
  } catch {
    // Fall through to newline-delimited key/value format.
  }

  const values = new Map<string, string>();
  for (const line of trimmedValue.split(/\r?\n/)) {
    const separatorIndex = line.indexOf("=");
    if (separatorIndex === -1) continue;
    values.set(line.slice(0, separatorIndex).trim(), line.slice(separatorIndex + 1).trim());
  }

  return {
    backendBaseUrl: values.get("backendBaseUrl") ?? values.get("backendUrl") ?? values.get("baseUrl") ?? "",
    apiKey: values.get("apiKey") ?? values.get("bearerToken") ?? values.get("token") ?? ""
  };
}

function getStringValue(payload: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = payload[key];
    if (typeof value === "string") return value.trim();
  }
  return "";
}

function redactApiKey(message: string, apiKey: string): string {
  const normalizedApiKey = apiKey.trim();
  if (!normalizedApiKey) return message;
  return message.split(normalizedApiKey).join("[redacted]");
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
