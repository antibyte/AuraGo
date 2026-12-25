    // The tree of values. Package D3; the hover of the editor (D4) and the console (D5) show the same one.
    //   renderVariableTree(host, item, options) -> { update, focus, dispose }     item: a value with `ref`, see dap-items.js

    function renderVariableTree(host) {
        host.textContent = notAvailable();
        return { update() {}, focus() {}, dispose() {} };
    }
