/**
 * Gallery "set as desktop wallpaper" action.
 *
 * Photos live in media mounts ("Photos/…"), so the wallpaper value keeps the
 * mount-qualified desktop path and the backend resolves that mount as its read
 * root. The menu entry is built here so gallery.js stays inside its line budget;
 * gallery-menus.js only places it in the image context menu.
 */
(function () {
    'use strict';

    /** Context-menu entry for one gallery image. */
    function menuItem(m, item) {
        const { t, readonly, actions } = m;
        return {
            id: 'set-wallpaper',
            label: t('desktop.gallery_set_wallpaper'),
            icon: 'image',
            fallback: '▣',
            disabled: !!readonly || !item || !item.path,
            action: () => actions.setWallpaper(item)
        };
    }

    /** Applies `item` to the active desktop space and confirms the change. */
    async function set(item, ctx, t, notify) {
        if (!item || !item.path || !ctx || typeof ctx.saveDesktopWallpaper !== 'function') return false;
        const applied = await ctx.saveDesktopWallpaper('file:' + item.path);
        if (applied && typeof notify === 'function') {
            notify({ title: t('desktop.app_gallery'), message: t('desktop.gallery_wallpaper_set', { name: item.name || item.path }) });
        }
        return applied === true;
    }

    window.GalleryWallpaper = { menuItem, set };
})();
