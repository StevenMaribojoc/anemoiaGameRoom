// src/game/rooms/testSectors.content.js
// NPC definitions and dialogue graphs for the test sectors room.
// One content file per room, imported by the room factory.

export const npcs = {
  blueguy: {
    spriteUrl: "/assets/blueguy_sheet.png",
    width:  20 / 30,  // matches CONFIG.player.planeWidth — same proportions as player sprite
    height: 1.0,      // matches CONFIG.player.planeHeight
    rows:   8,        // 8-direction sprite sheet (S, SW, W, NW, N, NE, E, SE top→bottom)
    cols:   1,        // single frame, no idle animation
    radius: 0.3,
    interactRadius: 1.0,
    trackPlayer: true,
  },
};

export const dialogues = {
  blueguy: {
    start: "intro1",
    nodes: {
      intro1: {
        speaker: "Blue Guy",
        text: "Hey the name's blueguy.",
        next: "intro2",
      },
      intro2: {
        speaker: "Blue Guy",
        text: "Not sure why they call me that. Wait you look familiar.",
        next: "question",
      },
      question: {
        speaker: "Blue Guy",
        text: "Have I seen you before?",
        choices: [
          { label: "Yes", next: "yes" },
          { label: "No",  next: "no"  },
        ],
      },
      yes: {
        speaker: "Blue Guy",
        text: "Oh cool, whats up man",
        next: null,
      },
      no: {
        speaker: "Blue Guy",
        text: "Stop trying to trick me weirdo",
        next: null,
      },
    },
  },
};
