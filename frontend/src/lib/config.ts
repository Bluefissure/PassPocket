export type ClientConfig = {
  backendBaseUrl: string;
  apiKey: string;
};

const storageKey = "passpocket.clientConfig";

export function loadClientConfig(): ClientConfig {
  const fallback: ClientConfig = {
    backendBaseUrl: "",
    apiKey: ""
  };

  try {
    const rawConfig = window.localStorage.getItem(storageKey);
    if (!rawConfig) return fallback;

    const parsedConfig = JSON.parse(rawConfig) as Partial<ClientConfig>;
    const loadedConfig = {
      backendBaseUrl: typeof parsedConfig.backendBaseUrl === "string" ? parsedConfig.backendBaseUrl : "",
      apiKey: ""
    };

    saveClientConfig(loadedConfig);
    return loadedConfig;
  } catch {
    return fallback;
  }
}

export function saveClientConfig(config: ClientConfig): void {
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({
      backendBaseUrl: config.backendBaseUrl.trim()
    })
  );
}

export function maskApiKey(apiKey: string): string {
  const normalizedApiKey = apiKey.trim();
  if (!normalizedApiKey) return "";
  if (normalizedApiKey.length <= 8) return `${normalizedApiKey.slice(0, 2)}••••${normalizedApiKey.slice(-2)}`;
  return `${normalizedApiKey.slice(0, 4)}••••${normalizedApiKey.slice(-4)}`;
}

