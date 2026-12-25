    // The bar that says which tool or packages are missing and sets them up after a click.
    //   showMissing(host, { tool, packages, project, then })   tool: a name of GET /tools; packages: 'node' or 'python', see
    //       missingPackages() in tools-model.js; then() goes on with what the user wanted once it is there. host is emptied
    //       first. Returns the function that takes the bar away

    function showMissing(host) {
        host.textContent = notAvailable();
        return () => { host.textContent = ''; };
    }
