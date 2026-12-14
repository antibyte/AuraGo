// GTK 3 and WebKitGTK 4.1 are supplied by the distribution. Resolve their stable
// C entry points at startup so the same source can be built without a target SDK.
#include "payload.h"
#include <dlfcn.h>

static void *symbol(void *library, const char *name) {
    void *p = dlsym(library, name);
    if (!p) {
        fprintf(stderr, "Missing system function: %s\n", name);
        exit(1);
    }
    return p;
}
#define API(type, name, args) type (*name) args = symbol(webkit, #name)
static const char *(*get_title)(void *);
static void (*set_title)(void *, const char *);
static void (*quit)(void);
static void title_changed(void *view, void *property, void *window) {
    const char *title = get_title(view);
    if (title && *title) set_title(window, title);
}
static void destroyed(void *window, void *data) { quit(); }

int main(void) {
    void *webkit = dlopen("libwebkit2gtk-4.1.so.0", RTLD_NOW | RTLD_LOCAL);
    void *z = dlopen("libz.so.1", RTLD_NOW | RTLD_LOCAL);
    if (!webkit || !z) {
        fputs("WasBas requires WebKitGTK 4.1 with WasmGC, GTK 3 and zlib.\n", stderr);
        return 1;
    }
    API(int, gtk_init_check, (int *, char ***));
    API(void *, gtk_window_new, (int));
    API(void, gtk_window_set_default_size, (void *, int, int));
    API(void, gtk_container_add, (void *, void *));
    API(void, gtk_widget_show_all, (void *));
    API(void, gtk_main, (void));
    API(void *, webkit_web_view_new, (void));
    API(void, webkit_web_view_load_html, (void *, const char *, const char *));
    API(unsigned long, g_signal_connect_data, (void *, const char *, void (*)(void), void *, void *, int));
    get_title = symbol(webkit, "webkit_web_view_get_title");
    set_title = symbol(webkit, "gtk_window_set_title");
    quit = symbol(webkit, "gtk_main_quit");
    Footer footer;
    FILE *file = fopen("/proc/self/exe", "rb");
    unsigned char *page = read_page(file, &footer, symbol(z, "uncompress"));
    if (file) fclose(file);
    if (!page || !gtk_init_check(NULL, NULL)) {
        fputs("Cannot open the application or the graphical display.\n", stderr);
        return 1;
    }
    char origin[64];
    page_origin(origin, &footer);
    void *window = gtk_window_new(0);
    void *view = webkit_web_view_new();
    gtk_window_set_default_size(window, 1024, 720);
    gtk_container_add(window, view);
    g_signal_connect_data(window, "destroy", (void (*)(void))destroyed, NULL, NULL, 0);
    g_signal_connect_data(view, "notify::title", (void (*)(void))title_changed, window, NULL, 0);
    webkit_web_view_load_html(view, (const char *)page, origin);
    free(page);
    gtk_widget_show_all(window);
    gtk_main();
    return 0;
}
