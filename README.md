# PassPocket

Self-hosted wallet pass generator. PassPocket creates signed Apple Wallet `.pkpass` files from card details, optional logo/background images, and a barcode value.

## Features

- React/Vite frontend for creating and previewing passes
- Fastify backend with signed `.pkpass` generation
- Separate logo and strip/background image uploads
- QR, Code 128, PDF417, Aztec, and UPC-A support
- Barcode image scanning for supported pass barcode formats
- Docker Compose deployment

## Certificates

Create an Apple Pass Type ID and certificate, then export/convert the certificate files:

```bash
openssl pkcs12 -in pass-cert.p12 -clcerts -nokeys -out signerCert.pem
openssl pkcs12 -in pass-cert.p12 -nocerts -out signerKey.pem
openssl x509 -inform DER -in AppleWWDRCAG4.cer -out wwdr.pem
```

Put these files in `certs/`:

- `signerCert.pem`
- `signerKey.pem`
- `wwdr.pem`

Never commit certificates or private keys.

## Environment

Backend variables:

- `PASS_TYPE_ID`
- `TEAM_ID`
- `ORGANIZATION_NAME`
- `CERT_PATH`
- `KEY_PATH`
- `WWDR_PATH`
- `CERT_PASSWORD` optional
- `BACKEND_API_KEYS` comma-separated API keys allowed to call pass creation and demo pass endpoints, such as `key1,key2`
- `CORS_ORIGINS` comma-separated browser origins allowed to call the backend, such as `https://example.com,http://localhost:5173`
- `BACKEND_PUBLIC_URL` optional public backend URL printed as a Config QR on startup, such as `https://api.example.com`
- `PORT` optional, defaults to `3000`
- `HOST` optional, defaults to `0.0.0.0`

For Docker Compose, create `.env` in the repo root:

```env
PASS_TYPE_ID=pass.com.example.passpocket
TEAM_ID=ABCDE12345
ORGANIZATION_NAME=PassPocket
CERT_PASSWORD=
BACKEND_API_KEYS=change-me
CORS_ORIGINS=http://localhost:5173,http://localhost:8080
BACKEND_PUBLIC_URL=https://api.example.com
```

## Development

Install dependencies:

```bash
cd backend
npm install

cd ../frontend
npm install
```

Run the backend:

```bash
cd backend
CERT_PATH=../certs/signerCert.pem \
KEY_PATH=../certs/signerKey.pem \
WWDR_PATH=../certs/wwdr.pem \
PASS_TYPE_ID=pass.com.example.passpocket \
TEAM_ID=ABCDE12345 \
BACKEND_API_KEYS=dev-key \
CORS_ORIGINS=http://localhost:5173 \
BACKEND_PUBLIC_URL=http://localhost:3000 \
npm run dev
```

Run the frontend:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api`, `/health`, and `/demo.pkpass` to `http://localhost:3000`.
In the frontend Settings modal, set Backend Base URL to `http://localhost:3000` or leave it empty when using the Vite proxy. Enter an API Key from `BACKEND_API_KEYS` manually or scan a Config QR each browser session.

## Frontend Security Model

- The public frontend can be hosted anywhere allowed by `CORS_ORIGINS`.
- Backend Base URL may be saved locally in `localStorage`.
- API keys and bearer tokens are never persisted by the frontend.
- API keys are held only in React runtime memory for the current page session.
- Users must scan a Config QR or enter the API key manually each session.
- Page refreshes clear the API key from runtime state.
- The frontend does not write API keys to `localStorage`, `sessionStorage`, IndexedDB, cookies, or URL query strings.
- This protects against accidental long-term token storage on shared devices.

Config QR payloads may be JSON, URL query parameters, or newline-delimited `key=value` text containing:

```json
{
  "backendBaseUrl": "https://api.example.com",
  "apiKey": "change-me"
}
```

After scanning, users confirm the parsed config. Backend Base URL is saved locally; API Key is loaded only into current runtime state and displayed only in masked form, such as `abcd••••wxyz`.

When `BACKEND_PUBLIC_URL` is set, the backend prints a Config QR on startup containing `backendBaseUrl` and the first value from `BACKEND_API_KEYS`. Scan it from the frontend Settings modal to load the backend URL and API key for the current session.

The pass form and Settings modal can scan QR codes with the device camera through `qr-scanner`. Pass QR scans fill Barcode value and select QR Code format. Config QR scans are parsed for Backend Base URL and API Key, then require confirmation before applying.

## Docker

```bash
docker compose up --build
```

Open `http://localhost:8080`.

## API

`GET /health`

```json
{ "ok": true }
```

`GET /api/auth-test`

Requires `Authorization: Bearer <key>` or `X-API-Key: <key>`.

```json
{ "ok": true }
```

`GET /demo.pkpass`

Requires `Authorization: Bearer <key>` or `X-API-Key: <key>`.

Returns a signed demo pass. Test this on iPhone Safari when checking certificate setup.

`POST /api/create-pass`

Requires `Authorization: Bearer <key>` or `X-API-Key: <key>`.

Multipart fields:

- `logoImage`: optional image file, compressed by the frontend before upload, 25 MB backend max
- `stripImage`: optional background image file, compressed by the frontend before upload, 25 MB backend max
- `cardImage`: legacy image field, 25 MB backend max, used for both logo and strip
- `cardName`: required, 120 characters max
- `barcodeValue`: required, 120 characters max
- `displayMemberId`: optional, 120 characters max
- `barcodeFormat`: `PKBarcodeFormatQR`, `PKBarcodeFormatCode128`, `PKBarcodeFormatPDF417`, `PKBarcodeFormatAztec`, or `UPC_A`

Response:

- `Content-Type: application/vnd.apple.pkpass`
- `Content-Disposition: attachment; filename="card.pkpass"`

## AI Authorship

No human-written application code is claimed in this repository. The code was generated by Codex, an AI coding agent.
