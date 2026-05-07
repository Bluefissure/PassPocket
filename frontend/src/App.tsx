import { FormEvent, useEffect, useMemo, useState } from "react";

const maxImageBytes = 5 * 1024 * 1024;

const barcodeFormats = [
  { label: "QR Code", value: "PKBarcodeFormatQR" },
  { label: "Code 128", value: "PKBarcodeFormatCode128" },
  { label: "UPC-A (image)", value: "UPC_A" },
  { label: "PDF417", value: "PKBarcodeFormatPDF417" },
  { label: "Aztec", value: "PKBarcodeFormatAztec" }
];

export function App() {
  const [cardImage, setCardImage] = useState<File | null>(null);
  const [cardName, setCardName] = useState("");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [displayMemberId, setDisplayMemberId] = useState("");
  const [barcodeFormat, setBarcodeFormat] = useState(barcodeFormats[0].value);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState("");

  const canSubmit = useMemo(
    () => Boolean(cardName.trim() && barcodeValue.trim() && !isSubmitting),
    [cardName, barcodeValue, isSubmitting]
  );

  useEffect(() => {
    if (!cardImage) {
      setPreviewUrl("");
      return;
    }

    const nextPreviewUrl = URL.createObjectURL(cardImage);
    setPreviewUrl(nextPreviewUrl);

    return () => URL.revokeObjectURL(nextPreviewUrl);
  }, [cardImage]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const formData = new FormData();
    if (cardImage) {
      formData.append("cardImage", cardImage);
    }
    formData.append("cardName", cardName);
    formData.append("barcodeValue", barcodeValue);
    formData.append("displayMemberId", displayMemberId);
    formData.append("barcodeFormat", barcodeFormat);

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/create-pass", {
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
    } catch {
      setError("Could not create the pass. Check that the backend is running.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace">
        <header className="page-header">
          <div>
            <p className="eyebrow">Self-hosted MVP</p>
            <h1>PassPocket</h1>
          </div>
          <a className="demo-link" href="/demo.pkpass">
            Download demo pass
          </a>
        </header>

        <form className="pass-form" onSubmit={handleSubmit}>
          <label>
            <span>Card image (optional)</span>
            <input
              type="file"
              accept="image/*"
              onChange={(event) => {
                const nextFile = event.currentTarget.files?.[0] ?? null;
                setError("");
                setSuccess("");

                if (!nextFile) {
                  setCardImage(null);
                  return;
                }

                const validationError = validateCardImage(nextFile);
                if (validationError) {
                  setCardImage(null);
                  event.currentTarget.value = "";
                  setError(validationError);
                  return;
                }

                setCardImage(nextFile);
              }}
            />
          </label>

          {previewUrl ? (
            <figure className="image-preview">
              <img src={previewUrl} alt="Selected membership card preview" />
              <figcaption>{cardImage?.name}</figcaption>
            </figure>
          ) : null}

          <label>
            <span>Card name</span>
            <input
              required
              maxLength={120}
              type="text"
              value={cardName}
              onChange={(event) => setCardName(event.currentTarget.value)}
              placeholder="Library Card"
            />
          </label>

          <label>
            <span>Barcode value</span>
            <input
              required
              maxLength={120}
              type="text"
              value={barcodeValue}
              onChange={(event) => setBarcodeValue(event.currentTarget.value)}
              placeholder="Enter barcode value"
            />
          </label>

          <label>
            <span>Member ID (display)</span>
            <input
              maxLength={120}
              type="text"
              value={displayMemberId}
              onChange={(event) => setDisplayMemberId(event.currentTarget.value)}
              placeholder="Gold member"
            />
          </label>

          <label>
            <span>Barcode format</span>
            <select value={barcodeFormat} onChange={(event) => setBarcodeFormat(event.currentTarget.value)}>
              {barcodeFormats.map((format) => (
                <option key={format.value} value={format.value}>
                  {format.label}
                </option>
              ))}
            </select>
          </label>

          {error ? <p className="error-message">{error}</p> : null}
          {success ? <p className="success-message">{success}</p> : null}

          <button type="submit" disabled={!canSubmit}>
            {isSubmitting ? "Creating pass..." : "Create .pkpass"}
          </button>
        </form>
      </section>
    </main>
  );
}

function validateCardImage(file: File): string {
  if (!file.type.startsWith("image/")) return "Choose an image file.";
  if (file.size > maxImageBytes) return "Card image must be 5 MB or smaller.";
  return "";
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
