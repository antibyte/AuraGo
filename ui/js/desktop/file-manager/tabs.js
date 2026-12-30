    // Tab Management for File Manager

    function initTabs(fmInstance) {
        if (!fmInstance.tabs) {
            const tabId = 'tab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
            fmInstance.tabs = [{
                id: tabId,
                path: fmInstance.currentPath || '',
                storage: { ...fmInstance.storage },
                history: [...fmInstance.history],
                historyIndex: fmInstance.historyIndex,
                selectedPaths: new Set(fmInstance.selectedPaths),
                scrollPosition: 0
            }];
            fmInstance.activeTabIndex = 0;
        }
    }

    function tabTitle(tab) {
        const sourceName = storageName({ ...fm, storage: tab.storage });
        if (!tab.path) return sourceName;
        return (tab.storage?.provider !== 'local' ? sourceName + ' · ' : '') + (tab.storage?.name || tab.path.split('/').pop());
    }

    function renderTabBarHtml() {
        initTabs(fm);
        
        const tabItems = fm.tabs.map((tab, idx) => {
            const active = idx === fm.activeTabIndex ? ' active' : '';
            const title = tabTitle(tab);
            return `<div class="fm-tab-wrap">
                <div class="fm-tab${active}" data-tab-index="${idx}" draggable="true" role="tab" aria-label="${esc(title)}" aria-selected="${idx === fm.activeTabIndex ? 'true' : 'false'}" tabindex="${idx === fm.activeTabIndex ? '0' : '-1'}">
                    <span class="fm-tab-icon">${iconMarkup('folder', 'F', 'fm-tab-folder-icon', 12, 'folder')}</span>
                    <span class="fm-tab-title" title="${esc(tab.path || '/')}">${esc(title)}</span>
                </div>
                ${fm.tabs.length > 1 ? `<button type="button" class="fm-tab-close" data-action="close-tab" data-tab-index="${idx}" title="${esc(t('desktop.close'))}: ${esc(title)}" aria-label="${esc(t('desktop.close'))}: ${esc(title)}">&times;</button>` : ''}
            </div>`;
        }).join('');
        
        return `<div class="fm-tab-bar" role="tablist">
            <div class="fm-tabs-container">${tabItems}</div>
            <button type="button" class="fm-tab-new" data-action="new-tab" title="${esc(t('desktop.fm.new_tab'))}" aria-label="${esc(t('desktop.fm.new_tab'))}">+</button>
        </div>`;
    }

    function createNewTab(path) {
        initTabs(fm);
        const location = storageLocation(path == null ? fm.currentPath : path);
        const newTab = {
            id: 'tab-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9),
            path: location.path,
            storage: { ...location },
            history: [location],
            historyIndex: 0,
            selectedPaths: new Set(),
            scrollPosition: 0
        };
        fm.tabs.push(newTab);
        switchTab(fm.tabs.length - 1);
    }

    function closeTab(index) {
        initTabs(fm);
        if (fm.tabs.length <= 1) return;
        syncActiveTab();
        const activeID = fm.tabs[fm.activeTabIndex].id;
        fm.tabs.splice(index, 1);
        const next = fm.tabs.findIndex(tab => tab.id === activeID);
        fm.activeTabIndex = -1;
        switchTab(next >= 0 ? next : Math.min(index, fm.tabs.length - 1));
    }

    function switchTab(index) {
        initTabs(fm);
        if (index < 0 || index >= fm.tabs.length) return;
        
        // Save current state to the active tab before switching
        const currentTab = fm.tabs[fm.activeTabIndex];
        if (currentTab) {
            currentTab.path = fm.currentPath;
            currentTab.storage = { ...fm.storage };
            currentTab.history = [...fm.history];
            currentTab.historyIndex = fm.historyIndex;
            currentTab.selectedPaths = new Set(fm.selectedPaths);
            const main = activeFileArea();
            currentTab.scrollPosition = main ? main.scrollTop : 0;
        }
        
        fm.activeTabIndex = index;
        const targetTab = fm.tabs[index];
        
        // Load state from the target tab
        fm.currentPath = targetTab.path;
        fm.storage = { ...targetTab.storage };
        fm.history = [...targetTab.history];
        fm.historyIndex = targetTab.historyIndex;
        fm.selectedPaths = new Set(targetTab.selectedPaths);
        fm.searchQuery = ''; // Reset search on tab switch
        
        const searchInput = fm.host ? fm.host.querySelector('.fm-search-input') : null;
        if (searchInput) searchInput.value = '';
        
        const instance = fm;
        const selection = new Set(targetTab.selectedPaths);
        const location = storageLocation();
        navigate(location, false).then(() => {
            if (!isLiveInstance(instance) || instance.tabs[instance.activeTabIndex]?.id !== targetTab.id || locationKey(storageLocation(instance.currentPath, instance)) !== locationKey(location)) return;
            instance.selectedPaths = selection;
            withInstance(instance, renderFileContent);
            const main = activeFileArea(instance);
            if (main) main.scrollTop = targetTab.scrollPosition || 0;
            instance.host.querySelector(`.fm-tab[data-tab-index="${index}"]`)?.focus({ preventScroll: true });
        });
    }

    let dragTabSourceIndex = null;
    
    function handleTabDragStart(e) {
        const index = parseInt(e.currentTarget.dataset.tabIndex);
        dragTabSourceIndex = index;
        e.dataTransfer.effectAllowed = 'move';
        e.stopPropagation();
    }

    function handleTabKeyDown(event) {
        const index = Number(event.currentTarget.dataset.tabIndex);
        let next = index;
        if (event.key === 'ArrowLeft') next = (index - 1 + fm.tabs.length) % fm.tabs.length;
        else if (event.key === 'ArrowRight') next = (index + 1) % fm.tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = fm.tabs.length - 1;
        else if (event.key === 'Enter' || event.key === ' ') next = index;
        else return;
        event.preventDefault();
        event.stopPropagation();
        switchTab(next);
    }
    
    function handleTabDragOver(e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        e.stopPropagation();
    }
    
    function handleTabDrop(e) {
        e.preventDefault();
        e.stopPropagation();
        const targetIndex = parseInt(e.currentTarget.dataset.tabIndex);
        if (dragTabSourceIndex !== null && dragTabSourceIndex !== targetIndex) {
            const moved = fm.tabs.splice(dragTabSourceIndex, 1)[0];
            fm.tabs.splice(targetIndex, 0, moved);
            
            // Adjust activeTabIndex if needed
            if (fm.activeTabIndex === dragTabSourceIndex) {
                fm.activeTabIndex = targetIndex;
            } else if (fm.activeTabIndex > dragTabSourceIndex && fm.activeTabIndex <= targetIndex) {
                fm.activeTabIndex--;
            } else if (fm.activeTabIndex < dragTabSourceIndex && fm.activeTabIndex >= targetIndex) {
                fm.activeTabIndex++;
            }
            
            renderAll();
        }
        dragTabSourceIndex = null;
    }

    function syncActiveTab(host) {
        initTabs(fm);
        if (fm.tabs && fm.tabs[fm.activeTabIndex]) {
            const currentTab = fm.tabs[fm.activeTabIndex];
            currentTab.path = fm.currentPath;
            currentTab.storage = { ...fm.storage };
            currentTab.history = [...fm.history];
            currentTab.historyIndex = fm.historyIndex;
            currentTab.selectedPaths = new Set(fm.selectedPaths);

            // Preserve the pointer target and existing tab listeners during a pane switch.
            const active = host?.querySelector('.fm-tab[aria-selected="true"]');
            if (!active) return;
            const title = tabTitle(currentTab);
            const label = active.querySelector('.fm-tab-title');
            active.setAttribute('aria-label', title);
            label.textContent = title;
            label.title = currentTab.path || '/';
            const close = active.nextElementSibling;
            if (close?.matches('.fm-tab-close')) {
                close.title = t('desktop.close') + ': ' + title;
                close.setAttribute('aria-label', close.title);
            }
        }
    }
