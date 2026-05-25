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
    return {
      backendBaseUrl: typeof parsedConfig.backendBaseUrl === "string" ? parsedConfig.backendBaseUrl : "",
      apiKey: typeof parsedConfig.apiKey === "string" ? parsedConfig.apiKey : ""
    };
  } catch {
    return fallback;
  }
}

export function saveClientConfig(config: ClientConfig): void {
  window.localStorage.setItem(
    storageKey,
    JSON.stringify({
      backendBaseUrl: config.backendBaseUrl.trim(),
      apiKey: config.apiKey.trim()
    })
  );
}

