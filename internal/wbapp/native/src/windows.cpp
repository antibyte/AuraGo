// Windowed Win32 host. The only local resource is an in-memory HTML response.
// NavigateToString would give us an opaque origin and a 2 MiB page limit.
#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#include <windows.h>
#include <shlobj.h>
#include <shlwapi.h>
#include <wrl.h>
#include <WebView2.h>
#include <zlib.h>
#include "payload.h"
using Microsoft::WRL::Callback;
using Microsoft::WRL::ComPtr;

static HWND window;
static ComPtr<ICoreWebView2Controller> controller;
static ComPtr<ICoreWebView2Environment> environment;
static unsigned char *page;
static Footer footer;
static wchar_t origin[64];

static HRESULT fail() {
    MessageBoxW(window, L"Cannot start this app. Check the package and the Microsoft Edge WebView2 Runtime.",
                L"WasBas", MB_ICONERROR);
    PostQuitMessage(1);
    return E_FAIL;
}

static void resize() {
    RECT rect;
    if (controller && GetClientRect(window, &rect)) controller->put_Bounds(rect);
}

static LRESULT CALLBACK process(HWND hwnd, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_SIZE: resize(); break;
    case WM_SETFOCUS:
        if (controller) controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        break;
    case WM_DPICHANGED: {
        const RECT *r = (const RECT *)l;
        SetWindowPos(hwnd, NULL, r->left, r->top, r->right - r->left, r->bottom - r->top,
                     SWP_NOZORDER | SWP_NOACTIVATE);
        break;
    }
    case WM_SYSCOMMAND:
        if (w == 0x1000) {
            MessageBoxW(hwnd, L"WasBas\nhttps://github.com/antibyte/AuraGo\n\n" WB_NOTICES,
                        L"WasBas", MB_OK);
            return 0;
        }
        break;
    case WM_DESTROY: PostQuitMessage(0); return 0;
    }
    return DefWindowProcW(hwnd, msg, w, l);
}

static HRESULT serve(ICoreWebView2 *, ICoreWebView2WebResourceRequestedEventArgs *args) {
    ComPtr<IStream> stream;
    stream.Attach(SHCreateMemStream(page, footer.size));
    ComPtr<ICoreWebView2WebResourceResponse> response;
    if (!stream || FAILED(environment->CreateWebResourceResponse(stream.Get(), 200, L"OK",
            L"Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\n"
            L"X-Content-Type-Options: nosniff\r\n", &response))) return fail();
    return args->put_Response(response.Get());
}

static HRESULT ready(HRESULT status, ICoreWebView2Controller *created) {
    if (FAILED(status) || !created) return fail();
    controller = created;
    ComPtr<ICoreWebView2> view;
    if (FAILED(controller->get_CoreWebView2(&view))) return fail();
    ComPtr<ICoreWebView2Settings> settings;
    if (FAILED(view->get_Settings(&settings))) return fail();
    settings->put_IsStatusBarEnabled(FALSE);
    settings->put_AreDefaultContextMenusEnabled(FALSE);
    settings->put_AreHostObjectsAllowed(FALSE);
    settings->put_IsWebMessageEnabled(FALSE);
    EventRegistrationToken token;
    auto navigate = Callback<ICoreWebView2NavigationStartingEventHandler>(
        [](ICoreWebView2 *, ICoreWebView2NavigationStartingEventArgs *args) {
            LPWSTR url = nullptr;
            args->get_Uri(&url);
            args->put_Cancel(!url || wcscmp(url, origin) != 0);
            CoTaskMemFree(url);
            return S_OK;
        });
    auto popup = Callback<ICoreWebView2NewWindowRequestedEventHandler>(
        [](ICoreWebView2 *, ICoreWebView2NewWindowRequestedEventArgs *args) {
            return args->put_Handled(TRUE);
        });
    auto title = Callback<ICoreWebView2DocumentTitleChangedEventHandler>(
        [](ICoreWebView2 *v, IUnknown *) {
            LPWSTR value = nullptr;
            if (SUCCEEDED(v->get_DocumentTitle(&value)) && value && *value) SetWindowTextW(window, value);
            CoTaskMemFree(value);
            return S_OK;
        });
    if (FAILED(view->add_NavigationStarting(navigate.Get(), &token)) ||
        FAILED(view->add_NewWindowRequested(popup.Get(), &token)) ||
        FAILED(view->add_DocumentTitleChanged(title.Get(), &token)) ||
        FAILED(view->AddWebResourceRequestedFilter(origin, COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT)) ||
        FAILED(view->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>(serve).Get(), &token)))
        return fail();
    resize();
    controller->put_IsVisible(TRUE);
    if (FAILED(view->Navigate(origin))) return fail();
    return S_OK;
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE, PWSTR, int show) {
    SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    wchar_t path[32768];
    if (!GetModuleFileNameW(NULL, path, ARRAYSIZE(path))) return fail();
    FILE *file = _wfopen(path, L"rb");
    page = read_page(file, &footer, uncompress);
    if (file) fclose(file);
    if (!page || FAILED(CoInitializeEx(NULL, COINIT_APARTMENTTHREADED))) return fail();
    char url[64];
    page_origin(url, &footer);
    MultiByteToWideChar(CP_UTF8, 0, url, -1, origin, ARRAYSIZE(origin));
    wchar_t *base = nullptr;
    if (FAILED(SHGetKnownFolderPath(FOLDERID_LocalAppData, 0, NULL, &base))) return fail();
    int n = swprintf_s(path, L"%s\\WasBas\\%.32s", base, origin + 11);
    CoTaskMemFree(base);
    if (n < 0) return fail();
    WNDCLASSW cls = {};
    cls.lpfnWndProc = process;
    cls.hInstance = instance;
    cls.lpszClassName = L"WasBasApp";
    cls.hCursor = LoadCursorW(NULL, IDC_ARROW);
    cls.hbrBackground = (HBRUSH)GetStockObject(BLACK_BRUSH);
    RegisterClassW(&cls);
    window = CreateWindowW(cls.lpszClassName, L"WasBas", WS_OVERLAPPEDWINDOW,
                           CW_USEDEFAULT, CW_USEDEFAULT, 1024, 720, NULL, NULL, instance, NULL);
    if (!window) return fail();
    AppendMenuW(GetSystemMenu(window, FALSE), MF_STRING, 0x1000, L"WasBas …");
    ShowWindow(window, show);
    auto created = Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>(
        [](HRESULT status, ICoreWebView2Environment *env) {
            if (FAILED(status) || !env) return fail();
            environment = env;
            if (FAILED(env->CreateCoreWebView2Controller(window,
                Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>(ready).Get()))) return fail();
            return S_OK;
        });
    if (FAILED(CreateCoreWebView2EnvironmentWithOptions(nullptr, path, nullptr, created.Get()))) return fail();
    MSG msg = {};
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    if (controller) controller->Close();
    controller.Reset();
    environment.Reset();
    CoUninitialize();
    free(page);
    return (int)msg.wParam;
}
