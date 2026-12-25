    // Where this window works: the item in the status bar and the menu that both it and the deck open.

    function workspaceStatusItem() {
        const remote = workspaceIsRemote();
        const status = workspaceChipState();
        const ws = activeWorkspace();
        const container = remote ? '' : containerStatus();
        const failed = ['lost', 'error', 'hostkey'].includes(status) || container === 'error';
        return {
            text: remote ? tr('codeStudio.workspaceChipRemote', 'SSH: {{name}}', { name: ws.deviceName || ws.host }) : tr('codeStudio.container', 'Container'),
            icon: failed ? 'warning' : remote ? 'server' : 'container', busy: status === 'connecting' || container === 'starting', tone: failed ? 'danger' : '',
            title: remote ? `${workspaceDisplayLabel(ws)} \u2014 ${workspaceHostLabel(ws)}\n${workspaceStatusText(status)}` : containerStatusLabel(),
            menu: true, dataset: { statusRemote: '', remoteState: status }, run: element => openWorkspaceMenu(element)
        };
    }

    // The menu of the deck and of the status bar: where this window works, and where else it can. The list is asked for
    // again each time; an answer that comes late updates the open menu.
    function openWorkspaceMenu(anchor) {
        const instance = state;
        const label = tr('codeStudio.workspaceMenu', 'Workspaces');
        const menu = openMenu(anchor || workspaceMenuAnchor(), workspaceMenuItems, { className: 'cs-ws-menu', label, title: label, minWidth: 320 });
        instance.workspaceMenu = menu;
        if (menu) workspaceLoadList(instance).then(bindInstance(instance, () => { if (menu.open) menu.update(); }));
        return menu;
    }

    function workspaceMenuAnchor() {
        const chip = state.deck && state.deck.element.querySelector('[data-ws-switcher]');
        return chip && chip.getClientRects().length ? chip : shellPart('[data-status-remote]');
    }

    function workspaceMenuItems() {
        const remotes = state.workspaces.filter(ws => ws.kind === 'ssh');
        const address = ws => `${workspaceHostLabel(ws)}:${WS_MODEL.displayRoot(ws)}`;
        const item = ws => {
            const remote = ws.kind === 'ssh';
            const status = remote ? workspaceDotState(ws) : '';
            return {
                type: 'radio', icon: remote ? 'server' : 'container', checked: ws.id === state.workspaceId, label: workspaceDisplayLabel(ws),
                hint: remote ? address(ws) : tr('codeStudio.workspaceLocalSub', 'Container \u00b7 /workspace'),
                detail: remote ? workspaceStatusText(status) : '', tone: status, run: () => switchWorkspace(ws.id)
            };
        };
        return [
            item(WS_MODEL.localWorkspace()),
            ...(remotes.length ? [{ header: tr('codeStudio.workspaceRecent', 'Recent SSH folders') }, ...remotes.map(item)] : []), { type: 'separator' },
            ...commandMenu(['workspace-connect', '?workspace-reconnect', '?workspace-disconnect']),
            {
                label: tr('codeStudio.workspaceForget', 'Remove from the list'), icon: 'trash', hidden: !remotes.length,
                items: remotes.map(ws => ({ label: workspaceDisplayLabel(ws), hint: address(ws), icon: 'server', tone: 'danger', run: () => workspaceRemove(ws.id) }))
            }
        ];
    }
