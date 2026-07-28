// src/game/dialogue.js
export class Dialogue {
  constructor() {
    this.active = false;

    this.speaker = "";
    this.lines = [];
    this.index = 0;

    // typing state
    this.typed = "";
    this.isTyping = false;
    this.typeSpeedMs = 18; // tweak: 14-22 feels good for Dogica
    this._typeTimer = null;

    // blink arrow
    this._blinkTimer = null;

    // DOM root
    this.root = document.createElement("div");
    this.root.style.position = "absolute";
    this.root.style.left = "50%";
    this.root.style.top = "15%";
    this.root.style.transform = "translateX(-50%)";
    this.root.style.width = "min(94vw, 540px)";
    this.root.style.padding = "10px 12px";
    this.root.style.paddingBottom = "20px";

    this.root.style.background = "rgba(0,0,0,0.65)";
    this.root.style.border = "1px solid rgba(255,255,255,0.18)";
    this.root.style.borderRadius = "10px";
    this.root.style.color = "#fff";

    // Dogica (make sure fonts.css is imported in main.js)
    this.root.style.fontFamily = '"Dogica", monospace';
    this.root.style.fontSize = "13px";
    this.root.style.lineHeight = "1.6";
    this.root.style.fontWeight = "400";

    this.root.style.display = "none";
    this.root.style.userSelect = "none";
    this.root.style.pointerEvents = "none";
    this.root.style.backdropFilter = "blur(2px)";
    this.root.style.boxShadow = "0 8px 24px rgba(0,0,0,0.45)";

    // fade
    this.root.style.opacity = "0";
    this.root.style.transition = "opacity 120ms ease-out";

    // Speaker label
    this.nameEl = document.createElement("div");
    this.nameEl.style.opacity = "0.9";
    this.nameEl.style.marginBottom = "6px";
    this.nameEl.style.fontFamily = '"Dogica", monospace';
    this.nameEl.style.fontWeight = "700";
    this.nameEl.style.fontSize = "13px";
    this.nameEl.style.letterSpacing = "0.02em";
    this.nameEl.style.display = "none";

    // Text
    this.textEl = document.createElement("div");

    //choices
    this.choicesEl = document.createElement("div");
    this.choicesEl.style.marginTop = "12px";
    this.choicesEl.style.display = "none";
    this.choicesEl.style.lineHeight = "1.8";
    this.choicesEl.style.pointerEvents = "auto"; // allow taps on choices even though root is pointer-events:none
    this._onChoiceSelect = null; // set by DialogueRunner

    // Arrow (bottom-right)
    this.hintEl = document.createElement("div");
    this.hintEl.textContent = "▶";
    this.hintEl.style.position = "absolute";
    this.hintEl.style.right = "10px";
    this.hintEl.style.bottom = "6px";
    this.hintEl.style.fontSize = "12px";
    this.hintEl.style.opacity = "0"; // hidden until line finishes

    this.root.appendChild(this.nameEl);
    this.root.appendChild(this.textEl);
    this.root.appendChild(this.choicesEl);
    this.root.appendChild(this.hintEl);
    document.body.appendChild(this.root);
  }

  // Backward compatible:
  // start(["line1","line2"])
  // start({ speaker: "???", lines: [...] })
  start(arg) {
    const speaker = typeof arg === "object" ? (arg.speaker ?? "") : "";
    const lines = typeof arg === "object" ? (arg.lines ?? []) : (arg ?? []);

    this.active = true;
    this.speaker = speaker;
    this.lines = lines;
    this.index = 0;

    this.root.style.display = "block";
    this.root.style.opacity = "0";

    // speaker UI
    if (this.speaker) {
      this.nameEl.textContent = this.speaker;
      this.nameEl.style.display = "block";
    } else {
      this.nameEl.textContent = "";
      this.nameEl.style.display = "none";
    }

    this.beginTyping();

    requestAnimationFrame(() => {
      this.root.style.opacity = "1";
    });

    this.startBlink();
  }

  // If typing: finish instantly.
  // If finished: go to next line or close.
  advance() {
    if (!this.active) return;

    if (this.isTyping) {
      this.finishTyping();
      return;
    }

    this.index++;
    if (this.index >= this.lines.length) {
      this.close();
    } else {
      this.beginTyping();
    }
  }

  close() {
    this.active = false;
    this.speaker = "";
    this.lines = [];
    this.index = 0;

    this.stopTyping();
    this.stopBlink();
    this.clearChoices();

    this.root.style.opacity = "0";
    window.setTimeout(() => {
      this.root.style.display = "none";
    }, 140);
  }

  // ---- typing ----

  beginTyping() {
    this.stopTyping();
    this.clearChoices();

    const full = this.lines[this.index] ?? "";
    this.typed = "";
    this.isTyping = true;

    // hide arrow while typing
    this.hintEl.style.opacity = "0";

    // update text immediately
    this.textEl.textContent = "";

    let i = 0;
    this._typeTimer = setInterval(() => {
      i++;
      this.typed = full.slice(0, i);
      this.textEl.textContent = this.typed;

      if (i >= full.length) {
        this.isTyping = false;
        this.stopTyping();
        this.updateArrowVisibility();
      }
    }, this.typeSpeedMs);
  }

  finishTyping() {
    if (!this.isTyping) return;
    const full = this.lines[this.index] ?? "";
    this.typed = full;
    this.textEl.textContent = full;
    this.isTyping = false;
    this.stopTyping();
    this.updateArrowVisibility();
  }

  stopTyping() {
    if (this._typeTimer) {
      clearInterval(this._typeTimer);
      this._typeTimer = null;
    }
  }

  // ---- arrow blink ----

  startBlink() {
    this.stopBlink();
    this.hintEl.style.opacity = "0";

    this._blinkTimer = setInterval(() => {
      if (!this.active) return;

      // Never blink while typing
      if (this.isTyping) {
        this.hintEl.style.opacity = "0";
        return;
      }

      // If last line, we hide the arrow entirely (optional behavior)
      if (this.index >= this.lines.length - 1) {
        this.hintEl.style.opacity = "0";
        return;
      }

      this.hintEl.style.opacity = (this.hintEl.style.opacity === "1") ? "0" : "1";
    }, 450);
  }

  stopBlink() {
    if (this._blinkTimer) {
      clearInterval(this._blinkTimer);
      this._blinkTimer = null;
    }
    this.hintEl.style.opacity = "0";
  }

  updateArrowVisibility() {
    // Optional rule: hide arrow on last line.
    if (this.index >= this.lines.length - 1) {
      this.hintEl.style.opacity = "0";
      return;
    }
    // allow blink timer to show it
    // set to 1 so it appears immediately after typing
    this.hintEl.style.opacity = "1";
  }


  // Choices functions

  setChoices(choices, selectedIndex = 0) {
    this.choicesEl.innerHTML = "";

    if (!choices || choices.length === 0) {
      this.choicesEl.style.display = "none";
      return;
    }

    this.choicesEl.style.display        = "flex";
    this.choicesEl.style.flexWrap       = "wrap";
    this.choicesEl.style.gap            = "8px";
    this.choicesEl.style.justifyContent = "flex-start";

    // Keep pill refs so hover can update the selected visual without rebuilding
    const pills = [];

    const applyPillStyle = (pill, isSelected, isHovered = false) => {
      const highlight = isSelected || isHovered;
      pill.style.border      = `1px solid ${highlight ? "rgba(255,255,255,0.65)" : "rgba(255,255,255,0.2)"}`;
      pill.style.background  = highlight ? "rgba(255,255,255,0.1)" : "transparent";
      pill.style.opacity     = highlight ? "1" : "0.55";
      pill.style.transition  = "border 80ms, background 80ms, opacity 80ms";
    };

    choices.forEach((c, i) => {
      const pill = document.createElement("div");
      pill.style.cssText = `
        padding: 7px 14px;
        cursor: pointer;
        font-family: "Dogica", monospace;
        font-size: 12px;
        line-height: 1.4;
        border-radius: 6px;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        white-space: nowrap;
        flex: 1 1 calc(50% - 4px);
        box-sizing: border-box;
        text-align: center;
      `;
      pill.textContent = c.label;
      applyPillStyle(pill, i === selectedIndex);
      pills.push(pill);

      // Mouse hover — highlight on enter, restore on leave
      pill.addEventListener("mouseenter", () => {
        applyPillStyle(pill, i === selectedIndex, true);
      });
      pill.addEventListener("mouseleave", () => {
        applyPillStyle(pill, i === selectedIndex, false);
      });

      const confirmChoice = () => {
        pill.style.transition = "none";
        pill.style.opacity = "1";
        let bright = true;
        const blink = setInterval(() => {
          bright = !bright;
          pill.style.background  = bright ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.03)";
          pill.style.borderColor = bright ? "rgba(255,255,255,1)"    : "rgba(255,255,255,0.2)";
        }, 70);
        pill.style.background  = "rgba(255,255,255,0.35)";
        pill.style.borderColor = "rgba(255,255,255,1)";
        setTimeout(() => { clearInterval(blink); this._onChoiceSelect?.(i); }, 280);
      };

      pill.addEventListener("touchstart", (e) => {
        e.stopPropagation();
        confirmChoice();
      }, { passive: true });

      pill.addEventListener("click", confirmChoice);

      this.choicesEl.appendChild(pill);
    });
  }

  clearChoices() {
    this.setChoices(null);
  }

}
