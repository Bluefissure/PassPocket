declare module "qrcode-terminal" {
  type GenerateOptions = {
    small?: boolean;
  };

  type QrCodeTerminal = {
    generate(input: string, callback?: (qrcode: string) => void): void;
    generate(input: string, options?: GenerateOptions, callback?: (qrcode: string) => void): void;
    setErrorLevel(errorLevel: "L" | "M" | "Q" | "H"): void;
  };

  const qrcode: QrCodeTerminal;
  export default qrcode;
}
