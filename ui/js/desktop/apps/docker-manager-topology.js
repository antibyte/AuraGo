/* Docker Manager topology: pure graph building and layout for the map (host level and stack level). A classic script
   (window.DockerManagerTopology) with no DOM work at load, so that scripts/test-docker-manager-ui.mjs can run it in a Node vm.
   FOUNDATION STUB: the function names and result shapes are fixed here, the real implementation follows with the map task.
     hostGraph(input)         -> {level: 'host', nodes: [], edges: []}
     stackGraph(input)        -> {level: 'stack', nodes: [], edges: []}
     layout(graph, size)      -> {width, height, nodes: [{id, x, y, w, h}], edges: [{id, from, to, path}]}   (deterministic)
     neighbours(graph, id)    -> {nodes: [ids], edges: [ids]}   (the whole connected path of a node) */
(function () {
    'use strict';

    const hostGraph = () => ({ level: 'host', nodes: [], edges: [] });
    const stackGraph = () => ({ level: 'stack', nodes: [], edges: [] });
    const layout = (graph, size) => ({ width: Number(size && size.width) || 0, height: Number(size && size.height) || 0, nodes: [], edges: [] });
    const neighbours = () => ({ nodes: [], edges: [] });

    window.DockerManagerTopology = { hostGraph, stackGraph, layout, neighbours };
})();
