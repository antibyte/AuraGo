// AppKit + WKWebView. Only the public 64-bit Objective-C signatures used here
// are needed to cross-compile the host. The linker resolves the system frameworks.
#include "payload.h"
extern int uncompress(unsigned char *, unsigned long *, const unsigned char *, unsigned long);
typedef struct { double x, y, width, height; } Rect;
@interface NSObject
+ (id)alloc;
- (id)init;
@end
@interface NSApplication : NSObject
+ (id)sharedApplication;
- (void)setDelegate:(id)delegate;
- (void)activateIgnoringOtherApps:(signed char)value;
- (void)run;
@end
@interface NSString : NSObject
+ (id)stringWithUTF8String:(const char *)text;
- (const char *)fileSystemRepresentation;
@end
@interface NSBundle : NSObject
+ (id)mainBundle;
- (NSString *)pathForResource:(id)name ofType:(id)ext;
- (id)objectForInfoDictionaryKey:(id)key;
@end
@interface NSURL : NSObject
+ (id)URLWithString:(id)url;
@end
@interface NSWindow : NSObject
- (id)initWithContentRect:(Rect)rect styleMask:(unsigned long)mask backing:(unsigned long)backing defer:(signed char)defer;
- (void)setTitle:(id)title;
- (void)setContentView:(id)view;
- (void)center;
- (void)makeKeyAndOrderFront:(id)sender;
@end
@interface WKWebViewConfiguration : NSObject
@end
@interface WKWebView : NSObject
- (id)initWithFrame:(Rect)frame configuration:(id)config;
- (id)loadHTMLString:(id)text baseURL:(id)url;
@end
@interface AppDelegate : NSObject
@end
@implementation AppDelegate
- (signed char)applicationShouldTerminateAfterLastWindowClosed:(id)sender { return 1; }
@end

int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        [app setDelegate:[[AppDelegate alloc] init]];
        NSBundle *bundle = [NSBundle mainBundle];
        NSString *path = [bundle pathForResource:@"app" ofType:@"wb"];
        if (!path) return 1;
        FILE *file = fopen([path fileSystemRepresentation], "rb");
        Footer footer;
        unsigned char *page = read_page(file, &footer, uncompress);
        if (file) fclose(file);
        if (!page) return 1;
        char origin[64];
        page_origin(origin, &footer);
        Rect frame = {0, 0, 1024, 720};
        NSWindow *window = [[NSWindow alloc] initWithContentRect:frame styleMask:15 backing:2 defer:0];
        WKWebView *view = [[WKWebView alloc] initWithFrame:frame configuration:[[WKWebViewConfiguration alloc] init]];
        [window setTitle:[bundle objectForInfoDictionaryKey:@"CFBundleName"]];
        [window setContentView:view];
        [window center];
        [window makeKeyAndOrderFront:0];
        [app activateIgnoringOtherApps:1];
        [view loadHTMLString:[NSString stringWithUTF8String:(const char *)page]
                     baseURL:[NSURL URLWithString:[NSString stringWithUTF8String:origin]]];
        free(page);
        [app run];
    }
    return 0;
}
