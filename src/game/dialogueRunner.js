// src/game/dialogueRunner.js

export class GameState {
  constructor() {
    this.flags = new Set();
    this.items = new Set();
    this.vars = new Map(); // optional: store key/value variables later
  }

  hasFlag(f) { return this.flags.has(f); }
  setFlag(f) { this.flags.add(f); }
  clearFlag(f) { this.flags.delete(f); }

  hasItem(i) { return this.items.has(i); }
  giveItem(i) { this.items.add(i); }
  takeItem(i) { this.items.delete(i); }

  getVar(k, fallback = null) { return this.vars.has(k) ? this.vars.get(k) : fallback; }
  setVar(k, v) { this.vars.set(k, v); }
}

export class DialogueRunner {
  /**
   * @param {object} opts
   * @param {import("./dialogue.js").Dialogue} opts.dialogue
   * @param {GameState} [opts.state]
   */
  constructor({ dialogue, state = new GameState() }) {
    this.dialogue = dialogue;
    this.state = state;

    this.active = false;
    this.graph = null;
    this.nodeId = null;

    this._lineIndex = 0;
    this._lines = [];

    this._choices = null;
    this._choiceIndex = 0;

    this._onEnd = null;
  }

  /**
   * Start a conversation graph.
   * graph = { start: "nodeId", nodes: { ... } }
   */
  start(graph, { startNodeId = null, onEnd = null } = {}) {
    this.active = true;
    this.graph = graph;
    this._onEnd = onEnd ?? null;

    const first = startNodeId ?? graph.start;
    this.goto(first);
  }

  stop() {
    this.active = false;
    this.graph = null;
    this.nodeId = null;
    this._lines = [];
    this._lineIndex = 0;
    this._choices = null;
    this._choiceIndex = 0;

    this.dialogue.close();
    if (this._onEnd) {
      const cb = this._onEnd;
      this._onEnd = null;
      cb({ state: this.state });
    }
  }

  isInChoices() {
    return Array.isArray(this._choices) && this._choices.length > 0;
  }

  // Move to a node and display its first line
  goto(nodeId) {
    const node = this.graph?.nodes?.[nodeId];
    if (!node) {
      console.warn("DialogueRunner: missing node", nodeId);
      this.stop();
      return;
    }

    // Node-level condition (optional)
    if (typeof node.condition === "function" && !node.condition(this.state)) {
      // If node isn't allowed, optionally jump elsewhere
      if (node.fallback) return this.goto(node.fallback);
      console.warn("DialogueRunner: node condition failed:", nodeId);
      this.stop();
      return;
    }

    this.nodeId = nodeId;

    // Apply side effects on enter (optional)
    this.applyEffects(node);

    // Normalize text to array
    const text = node.text ?? [];
    this._lines = Array.isArray(text) ? text : [String(text)];
    this._lineIndex = 0;

    // Start UI with speaker + first line (we pass full lines to Dialogue, but we still manage branching)
    // We'll just start dialogue with current line; subsequent lines are handled by runner.
    this.dialogue.start({
      speaker: node.speaker ?? "",
      lines: [this._lines[this._lineIndex] ?? ""],
    });

    // Clear any previous choices
    this._choices = null;
    this._choiceIndex = 0;
    this.dialogue._onChoiceSelect = null;
    this.dialogue.clearChoices();
  }

  applyEffects(nodeOrChoice) {
    const ef = nodeOrChoice?.effects;
    if (!ef) return;

    // flags
    if (Array.isArray(ef.setFlags)) {
      for (const f of ef.setFlags) this.state.setFlag(f);
    }
    if (Array.isArray(ef.clearFlags)) {
      for (const f of ef.clearFlags) this.state.clearFlag(f);
    }

    // items
    if (Array.isArray(ef.giveItems)) {
      for (const it of ef.giveItems) this.state.giveItem(it);
    }
    if (Array.isArray(ef.takeItems)) {
      for (const it of ef.takeItems) this.state.takeItem(it);
    }

    // vars
    if (ef.setVars && typeof ef.setVars === "object") {
      for (const [k, v] of Object.entries(ef.setVars)) this.state.setVar(k, v);
    }
  }

  // Called when player presses Space (or interact key)
  confirm() {
    if (!this.active) return;

    // If Dialogue is typing, finish typing first
    if (this.dialogue.isTyping) {
      this.dialogue.finishTyping();
      return;
    }

    // If we're in a choice menu, confirm selection
    if (this.isInChoices()) {
      const chosen = this._choices[this._choiceIndex];
      if (!chosen) return;

      // Apply choice effects
      this.applyEffects(chosen);

      // Move next
      if (chosen.next) {
        this.goto(chosen.next);
      } else {
        this.stop();
      }
      return;
    }

    // Otherwise advance within the node lines
    this._lineIndex++;
    if (this._lineIndex < this._lines.length) {
      // show next line in same node
      this.dialogue.start({
        speaker: this.graph.nodes[this.nodeId]?.speaker ?? "",
        lines: [this._lines[this._lineIndex]],
      });
      return;
    }

    // End of lines: present choices or go next
    const node = this.graph.nodes[this.nodeId];

    const choices = this.getAvailableChoices(node);
    if (choices.length > 0) {
      this._choices = choices;
      this._choiceIndex = 0;

      // Tap on a choice row: jump to that index and confirm immediately
      this.dialogue._onChoiceSelect = (i) => {
        this._choiceIndex = i;
        this.confirm();
      };

      this.dialogue.setChoices(this._choices, this._choiceIndex);

      // arrow hidden during choices (optional)
      this.dialogue.hintEl.style.opacity = "0";
      return;
    }

    if (node.next) {
      this.goto(node.next);
    } else {
      this.stop();
    }
  }

  moveChoice(delta) {
    if (!this.active) return;
    if (!this.isInChoices()) return;

    const n = this._choices.length;
    this._choiceIndex = (this._choiceIndex + delta + n) % n;
    this.dialogue.setChoices(this._choices, this._choiceIndex);
  }

  getAvailableChoices(node) {
    const raw = node?.choices ?? [];
    const out = [];

    for (const c of raw) {
      if (!c) continue;

      // conditional choice
      if (typeof c.condition === "function" && !c.condition(this.state)) continue;

      out.push({
        label: c.label ?? "…",
        next: c.next ?? null,
        effects: c.effects ?? null,
      });
    }
    return out;
  }
}

/**
 * Resolve a dialogue entry from a content file into a runnable graph.
 *
 * Supports three formats:
 *   string  → one-liner graph (no speaker, single line)
 *   object  → plain graph, used as-is every time
 *   array   → one graph per interaction; index driven by gameState.vars[`${id}_interactions`]
 *             (last element repeats on all subsequent interactions)
 *
 * Interaction count is incremented each time an array entry is resolved,
 * so the caller just calls resolveDialogue() and gets the right graph automatically.
 */
function toGraph(entry) {
  if (!entry) return null;
  if (typeof entry === "string") {
    return { start: "_", nodes: { _: { speaker: null, text: entry, next: null } } };
  }
  return entry; // already a full graph object
}

export function resolveDialogue(id, entry, gameState) {
  if (!entry) return null;

  if (Array.isArray(entry)) {
    const key = `${id}_interactions`;
    const count = gameState?.getVar(key, 0);
    gameState?.setVar(key, count + 1);
    return toGraph(entry[Math.min(count, entry.length - 1)]);
  }

  return toGraph(entry);
}
