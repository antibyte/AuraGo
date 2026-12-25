    // The ports the programs of the workspace listen on. For the other parts:
    //   openPort(port, { path, target })   target: 'preview' (the dock) or 'tab' (of the browser, only inside a click). It says
    //                                      what went wrong and resolves with true or false
    //   studioPorts()                      { port, addresses, pid, process, run_id } of GET /ports, as far as known
    //   portsOfRun(runId)                  the numbers of the ports of a run, [] while none is known
    //   event 'ports'                      a port came or went. { ports }

    async function openPort() {
        sayNotAvailable();
        return false;
    }

    function studioPorts() { return []; }

    function portsOfRun(runId) { return studioPorts().filter(entry => entry.run_id === runId).map(entry => entry.port); }
