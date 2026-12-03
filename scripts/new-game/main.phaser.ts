// {{NAME}}: Phaser starter. Steer with the mouse or a finger, collect the orbs.
import Phaser from 'phaser';

const ACCENT = Phaser.Display.Color.HexStringToColor('{{ACCENT}}').color;
const scoreEl = document.getElementById('score')!;

class PlayScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Arc;
  private orb!: Phaser.GameObjects.Arc;
  private score = 0;
  private target = new Phaser.Math.Vector2();

  constructor() { super('play'); }

  create() {
    const { width, height } = this.scale;
    this.player = this.add.circle(width / 2, height / 2, 14, ACCENT);
    this.target.set(width / 2, height / 2);
    const aim = (p: Phaser.Input.Pointer) => this.target.set(p.x, p.y);
    this.input.on('pointermove', aim);
    this.input.on('pointerdown', aim);
    this.orb = this.add.circle(0, 0, 9, 0xffd166);
    this.tweens.add({ targets: this.orb, scale: 1.25, yoyo: true, repeat: -1, duration: 500 });
    this.moveOrb();
  }

  private moveOrb() {
    const { width, height } = this.scale;
    this.orb.setPosition(Phaser.Math.Between(40, width - 40), Phaser.Math.Between(60, height - 40));
  }

  update(_t: number, dtMs: number) {
    const k = Math.min(1, (dtMs / 1000) * 8);
    this.player.x += (this.target.x - this.player.x) * k;
    this.player.y += (this.target.y - this.player.y) * k;
    if (Phaser.Math.Distance.Between(this.player.x, this.player.y, this.orb.x, this.orb.y) < 23) {
      this.score++; scoreEl.textContent = String(this.score); this.moveOrb();
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '{{BG}}',
  scale: { mode: Phaser.Scale.RESIZE, width: innerWidth, height: innerHeight },
  scene: [PlayScene],
});
