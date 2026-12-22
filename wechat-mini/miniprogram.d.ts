declare namespace WechatMiniprogram {
  interface RequestOption {
    url: string;
    method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD" | "OPTIONS";
    data?: unknown;
    header?: Record<string, string>;
    timeout?: number;
    success?: (res: RequestSuccessCallbackResult) => void;
    fail?: (err: { errMsg: string }) => void;
  }

  interface RequestSuccessCallbackResult {
    data: unknown;
    statusCode: number;
    header: Record<string, string>;
  }

  interface CustomEvent<D = Record<string, unknown>> {
    detail: D;
    currentTarget: { dataset: Record<string, string | undefined> };
    target: { dataset: Record<string, string | undefined> };
  }
}

interface WxApi {
  setNavigationBarColor(options: { frontColor: "#ffffff" | "#000000"; backgroundColor: string }): void;
  getMenuButtonBoundingClientRect(): { top: number; height: number; bottom: number };
  pageScrollTo(options: { scrollTop: number; duration: number }): void;
  request(option: WechatMiniprogram.RequestOption): void;
  getStorageSync<T = unknown>(key: string): T;
  setStorageSync(key: string, data: unknown): void;
  removeStorageSync(key: string): void;
  getStorageInfoSync(): { keys: string[] };
  showToast(option: { title: string; icon?: "success" | "error" | "loading" | "none"; duration?: number }): void;
  showModal(option: {
    title: string;
    content: string;
    confirmText?: string;
    cancelText?: string;
    success?: (res: { confirm: boolean; cancel: boolean }) => void;
  }): void;
  navigateTo(option: { url: string }): void;
  reLaunch(option: { url: string }): void;
  switchTab(option: { url: string }): void;
  navigateBack(option?: { delta?: number }): void;
  stopPullDownRefresh(): void;
  getNetworkType(option: { success?: (res: { networkType: string }) => void }): void;
  onNetworkStatusChange(cb: (res: { isConnected: boolean; networkType: string }) => void): void;
}

declare const wx: WxApi;
declare function setTimeout(handler: () => void, timeout: number): number;
declare function clearTimeout(id: number): void;
declare function setInterval(handler: () => void, timeout?: number): number;
declare function clearInterval(id: number): void;

declare function App<T extends Record<string, unknown>>(options: T & {
  onLaunch?: () => void;
  onShow?: () => void;
  onHide?: () => void;
}): void;

declare function Page<
  D extends Record<string, unknown>,
  M extends Record<string, unknown> = Record<string, unknown>
>(
  options: {
    data?: D;
    onLoad?: (query: Record<string, string | undefined>) => void;
    onShow?: () => void;
    onHide?: () => void;
    onUnload?: () => void;
    onPullDownRefresh?: () => void;
  } & M & ThisType<{
    data: D;
    setData(patch: Partial<D>, callback?: () => void): void;
  } & M>
): void;

declare function Component<
  P extends Record<string, unknown> = Record<string, unknown>,
  D extends Record<string, unknown> = Record<string, unknown>,
  M extends Record<string, unknown> = Record<string, unknown>
>(options: {
  properties?: P;
  data?: D;
  observers?: Record<
    string,
    (
      this: {
        data: D & { [K in keyof P]: unknown };
        setData(patch: Partial<D>): void;
      } & M,
      ...args: any[]
    ) => void
  >;
  methods?: M & ThisType<{
    data: D & { [K in keyof P]: unknown };
    setData(patch: Partial<D>): void;
    triggerEvent(name: string, detail?: unknown): void;
  } & M>;
}): void;
