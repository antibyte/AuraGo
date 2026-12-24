    // Very long wrapped lines. CodeMirror puts only the part around the view into the page and an empty block in place of the
    // rest. How high such a line is altogether it estimates, and the block does not make up for the difference: the numbers
    // and everything that is drawn beside the lines below were some rows away from their text. Here the block gets the height
    // that is missing. The last one of a line is taken: when it lies below the view, nothing that can be seen moves.

    const LONG_LINE = 10000; // characters; shorter lines have no such blocks

    const longLineParts = onceForEditor(cm => cm.ViewPlugin.fromClass(class {
        constructor(view) {
            this.view = view;
            this.measure = { key: this, read: () => this.read(), write: rests => rests.forEach(([block, height]) => { block.style.height = height + 'px'; }) };
            this.look();
        }

        update() {
            this.look();
        }

        look() {
            const { view } = this;
            if (view.lineWrapping && view.viewportLineBlocks.some(block => block.length > LONG_LINE)) view.requestMeasure(this.measure);
        }

        read() {
            const { view } = this;
            const rests = [];
            for (const line of view.contentDOM.querySelectorAll('.cm-line')) {
                const blocks = [...line.children].filter(child => child.nodeName === 'DIV' && child.style.height && !child.className);
                const block = blocks[blocks.length - 1];
                if (!block) continue;
                const missing = textBlock(view.lineBlockAt(view.posAtDOM(line))).height - line.getBoundingClientRect().height;
                if (Math.abs(missing) >= 1) rests.push([block, Math.max(0, (block.getBoundingClientRect().height + missing) / view.scaleY)]);
            }
            return rests;
        }
    }));

    registerEditorExtension('long-lines', { create: (_tab, cm) => longLineParts(cm) });

    // The text of a line without the rows that somebody else put above or below it, such as the references of a function.
    function textBlock(block) {
        return (Array.isArray(block.type) && block.type.find(part => part.type === 0)) || block; // 0: BlockType.Text
    }
