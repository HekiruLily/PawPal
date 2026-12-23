import { Platform, TurboModuleRegistry, type TurboModule } from 'react-native';

declare const process: { env?: { [key: string]: string | undefined } };

interface SourceCodeModule extends TurboModule {
  getConstants: () => { scriptURL?: string };
}

function metroHost(): string | null {
  const scriptURL = TurboModuleRegistry.get<SourceCodeModule>('SourceCode')
    ?.getConstants().scriptURL;
  if (!scriptURL || !/^https?:\/\//.test(scriptURL)) return null;
  try {
    const url = new URL(scriptURL);
    return url.hostname || null;
  } catch {
    return null;
  }
}

const configuredUrl =
  typeof process !== 'undefined' ? process.env?.REACT_NATIVE_API_URL : undefined;

export const BASE_URL =
  configuredUrl?.trim() ||
  `http://${metroHost() || (Platform.OS === 'android' ? '10.0.2.2' : 'localhost')}:8080`;
export const REQUEST_TIMEOUT = 15000;
