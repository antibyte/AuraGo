/* What the programs of the templates really print, recorded: TEMPLATE_SAMPLES[id]. The dialog for a new project shows it.
   Made by scripts/code-studio-template-samples.mjs from the running templates, do not edit it by hand.
   A sample is a list of { command } and { output }. TEMPLATE_PRINTS[id]: the template it was made from, also for the pictures. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioTemplateSamples = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const RECORDED = {
        "go-service": {
            "print": "cb0c9e4d6cfe70eb",
            "sample": [
                {
                    "command": "curl -d '{\"text\": \"Water the plants\"}' http://127.0.0.1:8080/api/notes"
                },
                {
                    "output": "{\"id\":1,\"text\":\"Water the plants\",\"created\":\"2026-12-25T11:36:58.6321123Z\"}"
                },
                {
                    "command": "curl http://127.0.0.1:8080/api/notes"
                },
                {
                    "output": "[{\"id\":1,\"text\":\"Water the plants\",\"created\":\"2026-12-25T11:36:58.6321123Z\"}]"
                }
            ]
        },
        "web-app": {
            "print": "b9e062d9848f59b9"
        },
        "python": {
            "print": "e7c08c4563bf0676",
            "sample": [
                {
                    "command": "python3 app/main.py"
                },
                {
                    "output": "Expenses from 2026-03-01 to 2026-03-27\n\nRent           780.00  ██████████████████████████████\nGroceries      246.50  █████████\nTravel         154.40  ██████\nEating out      70.50  ███\nBooks           41.90  ██\nPhone           19.99  █\n\nTotal        1,313.29"
                }
            ]
        },
        "desktop-app": {
            "print": "fdb66bc06fd0806b"
        },
        "wasbas": {
            "print": "83ee0913be00a3b8",
            "sample": [
                {
                    "command": "wasbas-dev run ."
                },
                {
                    "output": "# ###############################################\n#     #   #               #     #       #       #\n##### # # ### ########### ### # # ##### # ##### #\n# #   # #     #     #   #     # # #   # #   # # #\n# # ### ####### ##### # ####### # # ### ### # # #\n# #   #   #   #   #   #       #   #   #     # # #\n# ### ### # # # # # ######### ####### ####### # #\n#   #   # # #   #   #       #       #     #   # #\n# # ### # ##### ######### ##### ### # ##### # # #\n# #   # #     # #   #     #     # #   #   # #   #\n# ### # # ### # # # # ### # ##### ### # # # #####\n#   # # # #   #   # # #   #   #   #   # # #   # #\n# # # # ### ####### # # ##### ### # ### # ### # #\n# # # #     #     # # #   # #   #   #   # #   # #\n### ######### ### # # ### # ### ### # ### # ### #\n#   #     #   #   # #   #     #   # #   #   #   #\n# ### # ### # ##### ### ##### ### ##### ##### # #\n#     #     #           #       #             # #\n############################################### #"
                }
            ]
        }
    };

    return {
        TEMPLATE_SAMPLES: Object.freeze(Object.fromEntries(Object.entries(RECORDED).filter(([, entry]) => entry.sample).map(([id, entry]) => [id, entry.sample]))),
        TEMPLATE_PRINTS: Object.freeze(Object.fromEntries(Object.entries(RECORDED).map(([id, entry]) => [id, entry.print])))
    };
});
