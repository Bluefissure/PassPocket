import { FormEvent, useEffect, useMemo, useState } from "react";
import { ApiClientError, apiFetch, buildApiUrl, testBackendConnection } from "./lib/apiClient";
import { ClientConfig, loadClientConfig, saveClientConfig } from "./lib/config";

const maxImageBytes = 5 * 1024 * 1024;

const barcodeFormats = [
  { label: "QR Code", value: "PKBarcodeFormatQR" },
  { label: "Code 128", value: "PKBarcodeFormatCode128" },
  { label: "UPC-A (image)", value: "UPC_A" },
  { label: "PDF417", value: "PKBarcodeFormatPDF417" },
  { label: "Aztec", value: "PKBarcodeFormatAztec" }
];

export function App() {
  const [clientConfig, setClientConfig] = useState<ClientConfig>(() => loadClientConfig());
  const [draftConfig, setDraftConfig] = useState<ClientConfig>(() => loadClientConfig());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("");
  const [testingConnection, setTestingConnection] = useState(false);
  const [logoImage, setLogoImage] = useState<File | null>(null);
  const [stripImage, setStripImage] = useState<File | null>(null);
  const [cardName, setCardName] = useState("");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [displayMemberId, setDisplayMemberId] = useState("");
  const [barcodeFormat, setBarcodeFormat] = useState(barcodeFormats[0].value);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState("");
  const [stripPreviewUrl, setStripPreviewUrl] = useState("");

  const canSubmit = useMemo(
    () => Boolean(cardName.trim() && barcodeValue.trim() && !isSubmitting),
    [cardName, barcodeValue, isSubmitting]
  );
  const selectedBarcodeFormat = barcodeFormats.find((format) => format.value === barcodeFormat)?.label ?? "QR Code";
  const displayValue = displayMemberId.trim() || barcodeValue.trim() || "Member detail";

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

  function updateConfig(nextConfig: ClientConfig) {
    setDraftConfig(nextConfig);
    setClientConfig(nextConfig);
    saveClientConfig(nextConfig);
    setConnectionStatus("");
  }

  async function handleTestConnection() {
    setTestingConnection(true);
    setConnectionStatus("");

    try {
      await testBackendConnection(clientConfig);
      setConnectionStatus("Backend reachable.");
    } catch (connectionError) {
      setConnectionStatus(getConnectionErrorMessage(connectionError));
    } finally {
      setTestingConnection(false);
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
        setError(await readError(response));
        return;
      }

      const passBlob = await response.blob();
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
            <button type="button" className="icon-button settings-trigger" aria-label="Open settings" onClick={() => setSettingsOpen(true)}>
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
              <span className="status-pill">{isSubmitting ? "Generating" : "Ready"}</span>
            </div>

            <div className="upload-grid">
              <label className="upload-zone">
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => {
                    const nextFile = event.currentTarget.files?.[0] ?? null;
                    setError("");
                    setSuccess("");

                    if (!nextFile) {
                      setLogoImage(null);
                      return;
                    }

                    const validationError = validateImage(nextFile, "Logo image");
                    if (validationError) {
                      setLogoImage(null);
                      event.currentTarget.value = "";
                      setError(validationError);
                      return;
                    }

                    setLogoImage(nextFile);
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
                    const nextFile = event.currentTarget.files?.[0] ?? null;
                    setError("");
                    setSuccess("");

                    if (!nextFile) {
                      setStripImage(null);
                      return;
                    }

                    const validationError = validateImage(nextFile, "Background image");
                    if (validationError) {
                      setStripImage(null);
                      event.currentTarget.value = "";
                      setError(validationError);
                      return;
                    }

                    setStripImage(nextFile);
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
                <span className="field-label">Card name</span>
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
                <span className="field-label">Barcode value</span>
                <input
                  required
                  maxLength={120}
                  type="text"
                  value={barcodeValue}
                  onChange={(event) => setBarcodeValue(event.currentTarget.value)}
                  placeholder="Enter barcode value"
                />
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
                {!canSubmit && !isSubmitting ? "Add a card name and barcode value to continue." : "Pass output downloads as card.pkpass."}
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

                  <div
                    className={
                      barcodeFormat === "UPC_A"
                        ? "wallet-strip barcode-strip"
                        : "wallet-strip"
                    }
                  >
                    {barcodeFormat === "UPC_A" ? (
                      <WalletBarcode format={barcodeFormat} />
                    ) : stripPreviewUrl ? (
                      <img src={stripPreviewUrl} alt="Selected membership card background preview" />
                    ) : null}

                    {barcodeFormat !== "UPC_A" ? (
                      <div className="wallet-primary-field">
                        <strong>{cardName.trim() || "Card name"}</strong>
                      </div>
                    ) : null}
                  </div>

                  <div className="wallet-secondary-field">
                    <span>MEMBER ID</span>
                    <strong>{displayValue}</strong>
                  </div>

                  {barcodeFormat !== "UPC_A" ? (
                    <div className="wallet-barcode-zone">
                      <WalletBarcode format={barcodeFormat} />
                    </div>
                  ) : null}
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
                  onChange={(event) =>
                    updateConfig({
                      ...draftConfig,
                      backendBaseUrl: event.currentTarget.value
                    })
                  }
                  placeholder="https://api.example.com"
                />
              </label>

              <label className="field">
                <span className="field-label">API Key / Bearer Token</span>
                <input
                  type="password"
                  value={draftConfig.apiKey}
                  onChange={(event) =>
                    updateConfig({
                      ...draftConfig,
                      apiKey: event.currentTarget.value
                    })
                  }
                  placeholder="Paste backend API key"
                  autoComplete="off"
                />
              </label>
            </div>

            <div className="settings-actions">
              <button className="primary-button" type="button" onClick={handleTestConnection} disabled={testingConnection}>
                {testingConnection ? "Testing..." : "Test connection"}
              </button>
              {connectionStatus ? (
                <p className={connectionStatus === "Backend reachable." ? "notice notice-success" : "notice notice-error"}>
                  {connectionStatus}
                </p>
              ) : null}
            </div>

            <a className="secondary-action modal-link" href={buildApiUrl(clientConfig.backendBaseUrl, "/demo.pkpass")}>
              Download demo pass
            </a>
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

function validateImage(file: File, label: string): string {
  if (!file.type.startsWith("image/")) return `${label} must be an image file.`;
  if (file.size > maxImageBytes) return `${label} must be 5 MB or smaller.`;
  return "";
}

function getConnectionErrorMessage(error: unknown): string {
  if (error instanceof ApiClientError) return error.message;
  return "Backend unreachable";
}

function getSubmitErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) return error.message;
  return fallback;
}

async function readError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    return payload.error ?? "The server rejected the request.";
  } catch {
    return "The server rejected the request.";
  }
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
