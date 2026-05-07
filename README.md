# PassPocket

MVP self-hosted Apple Wallet pass generator. Users can upload a photo of a physical membership card, enter a card name, barcode value, and optional display member ID, then download a signed `.pkpass` file.

The first certificate smoke test is `GET /demo.pkpass`. Test that on iPhone Safari before debugging uploaded-image passes.

## Scope

Implemented:

- Fastify API with `GET /health`, `GET /demo.pkpass`, and `POST /api/create-pass`
- Vite React form for optional image upload, card details, barcode format, and `.pkpass` download
- `passkit-generator` signing with mounted certificate files
- `sharp` image resizing/cropping for Wallet assets
- Docker Compose deployment

Not implemented:

- User accounts
- OCR
- Push updates
- Google Wallet
- Uploaded image persistence

## Apple Developer Setup

1. In Apple Developer, create a Pass Type ID, for example `pass.com.example.passpocket`.
2. Create a Pass Type ID certificate for that Pass Type ID.
3. Install the certificate in Keychain Access and export it as a `.p12`.
4. Convert the `.p12` into PEM files:

```bash
openssl pkcs12 -in pass-cert.p12 -clcerts -nokeys -out signerCert.pem
openssl pkcs12 -in pass-cert.p12 -nocerts -out signerKey.pem
```

If you want an unencrypted key for unattended local development:

```bash
openssl rsa -in signerKey.pem -out signerKey.pem
```

5. Download the Apple Worldwide Developer Relations certificate from Apple and convert it to PEM if needed:

```bash
openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr.pem
```

Put these files in `PassPocket/certs/` for Docker Compose:

- `signerCert.pem`
- `signerKey.pem`
- `wwdr.pem`

Never commit certificate or private key files. The repository ignores `certs/`.

## Environment Variables

Backend variables:

- `PASS_TYPE_ID`: Apple Pass Type ID, such as `pass.com.example.passpocket`
- `TEAM_ID`: Apple Developer Team ID
- `ORGANIZATION_NAME`: Displayed pass organization name
- `CERT_PATH`: Path to `signerCert.pem`
- `KEY_PATH`: Path to `signerKey.pem`
- `WWDR_PATH`: Path to Apple WWDR PEM certificate
- `CERT_PASSWORD`: Optional private key passphrase
- `PORT`: Optional, defaults to `3000`
- `HOST`: Optional, defaults to `0.0.0.0`

For Docker Compose, create `PassPocket/.env`:

```env
PASS_TYPE_ID=pass.com.example.passpocket
TEAM_ID=ABCDE12345
ORGANIZATION_NAME=PassPocket
CERT_PASSWORD=
```

## Local Development

Install dependencies in each app:

```bash
cd PassPocket/backend
npm install

cd ../frontend
npm install
```

Run the backend:

```bash
cd PassPocket/backend
CERT_PATH=../certs/signerCert.pem \
KEY_PATH=../certs/signerKey.pem \
WWDR_PATH=../certs/wwdr.pem \
PASS_TYPE_ID=pass.com.example.passpocket \
TEAM_ID=ABCDE12345 \
npm run dev
```

Run the frontend:

```bash
cd PassPocket/frontend
npm run dev
```

Open `http://localhost:5173`. The Vite dev server proxies `/api`, `/health`, and `/demo.pkpass` to `http://localhost:3000`.

## Docker Compose

From `PassPocket/`:

```bash
docker compose up --build
```

Open `http://localhost:8080`.

The frontend container serves static files with nginx and proxies pass-generation routes to the backend service. Certificates are mounted read-only from `./certs` into `/run/certs`.

## API

`GET /health`

```json
{ "ok": true }
```

`GET /demo.pkpass`

Returns a static signed demo pass. Use iPhone Safari for the first end-to-end signing test.

`POST /api/create-pass`

Multipart fields:

- `cardImage`: optional image file, 5 MB max
- `cardName`: string, 120 characters max
- `barcodeValue`: string, 120 characters max
- `displayMemberId`: optional string, 120 characters max. If omitted, the barcode value is displayed.
- `barcodeFormat`: one of `PKBarcodeFormatQR`, `PKBarcodeFormatCode128`, `PKBarcodeFormatPDF417`, `PKBarcodeFormatAztec`, `UPC_A`

`UPC_A` is rendered into the pass strip image because Apple Wallet does not support UPC-A as a native pass barcode format.

Response headers:

- `Content-Type: application/vnd.apple.pkpass`
- `Content-Disposition: attachment; filename="card.pkpass"`
