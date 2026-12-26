/* Two Radar choices in the application event catalog for the isolated editor smoke. */
(function () {
    'use strict';
    const fx = window.edFixture;
    const manual = fx.catalog.node_types.find(t => t.type === 'trigger.manual');
    fx.registerNode({
        ...manual, type: 'trigger.app_event', label: 'App-Ereignis', summary: '{event}',
        params: [{ name: 'event', kind: 'select', label: 'Ereignis', default: 'radar_down', options: [
            { value: 'radar_down', label: 'Radar · Gerät nicht erreichbar' },
            { value: 'radar_recovered', label: 'Radar · Wieder erreichbar' }
        ] }]
    });
    const first = fx.flow().rec.draft.nodes[0];
    Object.assign(first, { type: 'trigger.app_event', label: 'Radar', params: { event: 'radar_down' } });
})();
