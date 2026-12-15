import Phaser from "phaser";
import type { PortfolioWorld } from "../data/portfolioWorlds";
import { createPadState, PAD_EVENT, type PadButton, type PadState } from "../pad";

export class WorldScene extends Phaser.Scene {
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    private waveKey?: Phaser.Input.Keyboard.Key;
    private player!: Phaser.Physics.Arcade.Sprite;
    private platforms!: Phaser.Physics.Arcade.StaticGroup;
    private interactiveBlocks!: Phaser.Physics.Arcade.StaticGroup;
    private activeWorld?: PortfolioWorld;
    private isWaving = false;
    private backKey?: Phaser.Input.Keyboard.Key;
    private touchDirection: -1 | 0 | 1 = 0;
    private touchJumpQueued = false;
    private touchWaveActive = false;
    private pendingWavePointer?: Phaser.Input.Pointer;
    private pendingWaveTimer?: Phaser.Time.TimerEvent;
    private touchMeta = new Map<
        number,
        {
            zone: "left" | "center" | "right";
            downTimestamp: number;
            moved: boolean;
            waveFromPointer: boolean;
        }
    >();
    private inputLocked = false;
    private backButton?: Phaser.GameObjects.Container;
    private backButtonPointerId?: number;
    private hintText?: Phaser.GameObjects.Text;
    private pipeSprite?: Phaser.Physics.Arcade.Image;
    private isNearPipe = false;
    /**
     * Botones de la carcasa pulsados *desde que arrancó esta escena*. Se lleva
     * aparte del estado del host a propósito: el A con el que se eligió el mundo
     * en el menú sigue pulsado al llegar, y no debe contar como un salto.
     */
    private padHeld: PadState = createPadState();

    constructor() {
        super("WorldScene");
    }

    create() {
        const worlds = (this.registry.get("portfolioWorlds") || []) as PortfolioWorld[];
        this.activeWorld = this.getSelectedWorld(worlds);
        this.cameras.main.setBackgroundColor(0x000000);
        this.cursors = this.input.keyboard!.createCursorKeys();
        this.waveKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.B);
        this.backKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.BACKSPACE);

        this.addWorldBackground();
        this.setupPlatforms();
        this.addWorldStructures();
        this.spawnPlayer();
        this.setupTouchControls();
        this.createBackButton();
        this.createHintText();
        this.setupPad();
    }

    private setupPad() {
        this.padHeld = createPadState();
        const onPad = (button: PadButton, pressed: boolean) => {
            if (!pressed) {
                this.padHeld[button] = false;
                return;
            }
            this.padHeld[button] = true;
            if (this.inputLocked) return;

            // START y SELECT hacen lo que Backspace: volver al menú.
            if (button === "start" || button === "select") {
                if (!document.querySelector(".portfolio-modal.open")) {
                    this.scene.start("MenuScene");
                }
                return;
            }

            // B sobre la tubería entra en ella, como la tecla B.
            if (button === "b" && this.isNearPipe) {
                this.enterPipe();
            }
        };
        this.game.events.on(PAD_EVENT, onPad);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off(PAD_EVENT, onPad));
    }

    update() {
        const modalOpen = Boolean(document.querySelector(".portfolio-modal.open"));
        // Lo pone la página vía `handle.setInputBlocked()` mientras dura una
        // interacción suya —un toque que empieza en el botón de cerrar.
        const hostBlock = Boolean(this.registry.get("inputBlocked"));
        const shouldLock = modalOpen || hostBlock;
        if (shouldLock && !this.inputLocked) {
            this.resetTouchInputs();
        }
        this.inputLocked = shouldLock;

        this.handleWaveInput();
        this.handleMovement();
        this.checkPipeProximity();

        if (this.backKey && Phaser.Input.Keyboard.JustDown(this.backKey)) {
            const openModal = document.querySelector(".portfolio-modal.open");
            if (!openModal) {
                this.scene.start("MenuScene");
                return;
            }
        }

        if (this.isNearPipe && this.waveKey && Phaser.Input.Keyboard.JustDown(this.waveKey)) {
            this.enterPipe();
        }

        if (this.isNearPipe && this.touchWaveActive && this.isWaving) {
            this.enterPipe();
        }
    }

    private getSelectedWorld(worlds: PortfolioWorld[]): PortfolioWorld | undefined {
        if (!worlds.length) return undefined;
        const selectedId = this.registry.get("selectedWorldId") as string | undefined;
        const match = selectedId ? worlds.find((world) => world.id === selectedId) : undefined;
        return match ?? worlds[0];
    }

    private addWorldBackground() {
        if (!this.activeWorld) return;
        const { width, height } = this.scale;
        const bg = this.add.image(width / 2, height / 2, this.activeWorld.background.key);

        const scaleX = width / bg.width;
        const scaleY = height / bg.height;
        const scaleBoost = this.activeWorld?.id === "experience" ? 1.03 : 1;
        const scale = Math.max(scaleX, scaleY) * scaleBoost;

        bg.setScale(scale);
        bg.setScrollFactor(0);
        bg.setDepth(-2);
    }

    private setupPlatforms() {
        this.platforms = this.physics.add.staticGroup();
        this.interactiveBlocks = this.physics.add.staticGroup();
        const { width, height } = this.scale;
        const ground = this.platforms.create(width / 2, height - 10, "ground") as Phaser.Physics.Arcade.Image;
        ground.setScale(width / 16, 6);
        ground.setVisible(false);
        ground.refreshBody();
    }

    private addWorldStructures() {
        const activeWorld = this.activeWorld;
        if (!activeWorld?.structures) return;
        const { pipe, blocks } = activeWorld.structures;

        if (pipe) {
            this.pipeSprite = this.platforms.create(pipe.x, pipe.y, "pipe") as Phaser.Physics.Arcade.Image;
            this.pipeSprite.setDisplaySize(pipe.width, pipe.height);
            this.pipeSprite.setTint(activeWorld.color);
            this.pipeSprite.setVisible(false);
            this.pipeSprite.refreshBody();
        }

        blocks.forEach((blockData, index) => {
            const interactiveIndex = (activeWorld.id === "experience" || activeWorld.id === "projects") ? 2 : 0;
            const targetGroup = index === interactiveIndex ? this.interactiveBlocks : this.platforms;

            const block = targetGroup.create(blockData.x, blockData.y, "brick-block") as Phaser.Physics.Arcade.Image;
            block.setDisplaySize(blockData.width, blockData.height);
            block.setTint(activeWorld.color);
            block.setVisible(false);
            block.refreshBody();

            if (index === interactiveIndex) {
                block.setData("worldId", activeWorld.id);
                block.setData("isHit", false);
            }
        });
    }

    private spawnPlayer() {
        this.player = this.physics.add.sprite(120, 520, "player");
        this.player.setCollideWorldBounds(true);
        this.player.setBounce(0.15);
        this.player.setDragX(650);
        this.player.setMaxVelocity(320, 800);
        this.player.setScale(0.2);
        const body = this.player.body as Phaser.Physics.Arcade.Body;
        body.setSize(this.player.width * 0.3, this.player.height * 0.8);
        body.setOffset(this.player.width * 0.225, this.player.height * 0.1);
        this.physics.add.collider(this.player, this.platforms);

        this.physics.add.collider(
            this.player,
            this.interactiveBlocks,
            this.onPlayerHitBlock,
            undefined,
            this
        );

        this.player.play("player-idle");
    }

    private setupTouchControls() {
        if (!this.sys.game.device.input.touch) {
            return;
        }

        this.input.addPointer(2);
        this.input.on("pointerdown", this.handlePointerDown, this);
        this.input.on("pointermove", this.handlePointerMove, this);
        this.input.on("pointerup", this.handlePointerUp, this);
        this.input.on("pointerupoutside", this.handlePointerUp, this);
    }

    private isTouchingBackButton(x: number, y: number): boolean {
        if (!this.backButton) return false;

        const buttonX = this.backButton.x;
        const buttonY = this.backButton.y;
        const hitRadius = 120;

        const distance = Math.sqrt(
            Math.pow(x - buttonX, 2) + Math.pow(y - buttonY, 2)
        );

        return distance <= hitRadius;
    }

    private setBackButtonPressed(pressed: boolean) {
        if (!this.backButton) return;

        const background = this.backButton.getData('background');
        const border = this.backButton.getData('border');
        const icon = this.backButton.getData('icon');

        if (background) {
            background.setAlpha(pressed ? 0.95 : 0.85);
        }
        if (border) {
            border.setStrokeStyle(2.5, 0x5CE68E, pressed ? 1 : 0.85);
        }
        if (icon) {
            const originalScale = icon.getData('originalScale') || 1;
            icon.setScale(pressed ? originalScale * 0.95 : originalScale);
        }
    }

    private createHintText() {
        const { width } = this.scale;
        const padding = 20;

        const background = this.add.graphics();
        background.fillStyle(0x000000, 0.6);
        background.fillRoundedRect(0, 0, 450, 100, 10);
        background.lineStyle(1, 0x5CE68E, 0.3);
        background.strokeRoundedRect(0, 0, 450, 100, 10);

        if (this.sys.game.device.input.touch) {
            this.hintText = this.add.text(225, 50, 'D-pad to move • A to jump. Press B on\nthe pipe or START to return to the menu', {
                fontSize: '17px',
                color: '#ffffff',
                fontFamily: 'monospace',
                align: 'right',
                lineSpacing: 6
            });
        } else {
            this.hintText = this.add.text(225, 50, '← → Arrows to move ↑ to jump. Hold B to\nenter the pipe and return to the menu', {
                fontSize: '17px',
                color: '#ffffff',
                fontFamily: 'monospace',
                align: 'right',
                lineSpacing: 6
            });
        }

        this.hintText.setOrigin(0.5, 0.5);
        this.hintText.setAlpha(0.85);

        const container = this.add.container(width - 450 - padding, padding);
        container.add([background, this.hintText]);
        container.setScrollFactor(0);
        container.setDepth(100);
    }

    private createBackButton() {
        const buttonSize = 52;
        const padding = 18;

        this.backButton = this.add.container(padding + buttonSize / 2, padding + buttonSize / 2);
        this.backButton.setScrollFactor(0);
        this.backButton.setDepth(10000);

        const shadow = this.add.circle(1, 1, buttonSize / 2, 0x000000, 0.4);

        const backgroundOuter = this.add.circle(0, 0, buttonSize / 2, 0x1a1a2e, 0.85);
        const backgroundInner = this.add.circle(0, -2, buttonSize / 2 - 2, 0x2a2a4e, 0.5);

        const border = this.add.circle(0, 0, buttonSize / 2, 0x5CE68E, 0);
        border.setStrokeStyle(2.5, 0x5CE68E, 0.85);

        const icon = this.add.image(0, -1, "home-icon");
        icon.setDisplaySize(24, 24);
        icon.setTint(0x5CE68E);
        icon.setAlpha(0.95);
        icon.setData('originalScale', icon.scaleX);

        this.backButton.add([shadow, backgroundOuter, backgroundInner, border, icon]);

        this.backButton.setData('background', backgroundOuter);
        this.backButton.setData('border', border);
        this.backButton.setData('icon', icon);

        if (!this.sys.game.device.input.touch) {
            this.backButton.setInteractive(
                new Phaser.Geom.Circle(0, 0, buttonSize / 2),
                Phaser.Geom.Circle.Contains,
            );
            this.backButton.on("pointerover", () => {
                this.input.setDefaultCursor("pointer");
            });
            this.backButton.on("pointerdown", () => {
                backgroundOuter.setAlpha(0.95);
                border.setStrokeStyle(2.5, 0x5CE68E, 1);
            });
            this.backButton.on("pointerup", () => {
                backgroundOuter.setAlpha(0.85);
                border.setStrokeStyle(2.5, 0x5CE68E, 0.85);
                const openModal = document.querySelector('.portfolio-modal.open');
                if (!openModal) {
                    this.scene.start("MenuScene");
                }
            });
            this.backButton.on("pointerout", () => {
                backgroundOuter.setAlpha(0.85);
                border.setStrokeStyle(2.5, 0x5CE68E, 0.85);
                this.input.setDefaultCursor("default");
            });
        }
    }

    private checkPipeProximity() {
        if (!this.pipeSprite || !this.player) return;

        const pipeBody = this.pipeSprite.body as Phaser.Physics.Arcade.Body;
        const playerBody = this.player.body as Phaser.Physics.Arcade.Body;

        const isAbovePipe = playerBody.bottom <= pipeBody.top + 5;
        const isOnPipe = playerBody.bottom >= pipeBody.top - 5;
        const horizontallyAligned =
            playerBody.center.x > pipeBody.left + 10 &&
            playerBody.center.x < pipeBody.right - 10;
        const isTouchingGround = playerBody.touching.down;

        this.isNearPipe = isAbovePipe && isOnPipe && horizontallyAligned && isTouchingGround;
    }

    private enterPipe() {
        if (this.inputLocked) return;

        this.inputLocked = true;

        this.tweens.add({
            targets: this.player,
            y: this.player.y + 50,
            alpha: 0,
            duration: 400,
            ease: 'Power2',
            onComplete: () => {
                this.scene.start("MenuScene");
            }
        });
    }


    private getTouchZone(x: number): "left" | "center" | "right" {
        const { width } = this.scale;
        const leftBoundary = width / 3;
        const rightBoundary = (width / 3) * 2;
        if (x < leftBoundary) return "left";
        if (x > rightBoundary) return "right";
        return "center";
    }

    private getPointerMeta(pointer: Phaser.Input.Pointer) {
        let meta = this.touchMeta.get(pointer.id);
        if (!meta) {
            meta = {
                zone: "center",
                downTimestamp: this.time.now,
                moved: false,
                waveFromPointer: false,
            };
            this.touchMeta.set(pointer.id, meta);
        }
        return meta;
    }

    private handlePointerDown(pointer: Phaser.Input.Pointer) {
        if (this.inputLocked) return;
        if (!pointer.primaryDown) return;

        if (this.backButton && this.isTouchingBackButton(pointer.x, pointer.y)) {
            this.backButtonPointerId = pointer.id;
            this.setBackButtonPressed(true);
            return;
        }

        const meta = this.getPointerMeta(pointer);
        meta.downTimestamp = this.time.now;
        meta.moved = false;
        const zone = this.getTouchZone(pointer.x);
        meta.zone = zone;

        if (zone === "center") {
            meta.waveFromPointer = false;
            this.scheduleWaveFromPointer(pointer);
        } else {
            this.cancelPendingWave(pointer);
            this.touchDirection = zone === "left" ? -1 : 1;
            meta.waveFromPointer = false;
        }
    }

    private handlePointerMove(pointer: Phaser.Input.Pointer) {
        if (this.inputLocked) return;
        if (!pointer.isDown) return;

        // Un puntero que nació sobre el botón nunca mueve al jugador; al salir del
        // botón se cancela la pulsación, como haría un botón nativo.
        if (this.backButtonPointerId === pointer.id) {
            if (!this.isTouchingBackButton(pointer.x, pointer.y)) {
                this.backButtonPointerId = undefined;
                this.setBackButtonPressed(false);
            }
            return;
        }

        // Un puntero que no empezó en el lienzo (la carcasa) no mueve al jugador.
        const meta = this.touchMeta.get(pointer.id);
        if (!meta) return;
        meta.moved = true;
        const zone = this.getTouchZone(pointer.x);
        const previousZone = meta.zone;
        if (zone === previousZone) return;
        meta.zone = zone;

        if (zone === "center") {
            this.touchDirection = 0;
            meta.waveFromPointer = false;
            this.scheduleWaveFromPointer(pointer);
        } else {
            this.cancelPendingWave(pointer);
            if (meta.waveFromPointer) {
                this.touchWaveActive = false;
                this.stopWave();
                meta.waveFromPointer = false;
            }
            this.touchDirection = zone === "left" ? -1 : 1;
        }
    }

    private handlePointerUp(pointer: Phaser.Input.Pointer) {
        if (this.inputLocked) return;

        // Solo cuenta como pulsación del botón si el dedo también empezó ahí.
        if (this.backButtonPointerId === pointer.id) {
            this.backButtonPointerId = undefined;
            this.setBackButtonPressed(false);

            const openModal = document.querySelector('.portfolio-modal.open');
            if (!openModal) {
                this.scene.start('MenuScene');
            }
            return;
        }

        // Sólo cuentan los toques que empezaron en el lienzo. El dedo que se
        // levanta de un botón de la carcasa también llega aquí como
        // `pointerupoutside` (Phaser escucha `touchend` en window) y, sin esta
        // guarda, cualquier botón hacía saltar al soltarlo.
        const meta = this.touchMeta.get(pointer.id);
        if (!meta) return;
        const zone = meta.zone;
        const moved = meta.moved;
        const waveFromPointer = meta.waveFromPointer;
        const duration = this.time.now - meta.downTimestamp;

        this.cancelPendingWave(pointer);
        if (waveFromPointer) {
            this.touchWaveActive = false;
            this.stopWave();
            meta.waveFromPointer = false;
        }

        if (zone === "left" || zone === "right") {
            this.touchDirection = 0;
        }

        if (!waveFromPointer && (duration < 200 || (!moved && duration < 250))) {
            this.touchJumpQueued = true;
        }

        this.touchMeta.delete(pointer.id);
    }

    private scheduleWaveFromPointer(pointer: Phaser.Input.Pointer) {
        if (this.inputLocked) return;
        this.cancelPendingWave(pointer);
        this.touchDirection = 0;
        this.pendingWavePointer = pointer;
        const meta = this.getPointerMeta(pointer);
        this.pendingWaveTimer = this.time.delayedCall(
            250,
            () => {
                if (!pointer.isDown) return;
                this.touchWaveActive = true;
                meta.waveFromPointer = true;
                if (!this.isWaving) {
                    this.startWave();
                } else {
                    this.player.play("player-wave", true);
                }
            },
            undefined,
            this,
        );
    }

    private cancelPendingWave(pointer?: Phaser.Input.Pointer) {
        if (pointer && this.pendingWavePointer && this.pendingWavePointer.id !== pointer.id) {
            return;
        }
        this.pendingWaveTimer?.remove(false);
        this.pendingWaveTimer = undefined;
        this.pendingWavePointer = undefined;
    }

    private resetTouchInputs() {
        this.touchDirection = 0;
        this.touchJumpQueued = false;
        this.touchWaveActive = false;
        this.pendingWaveTimer?.remove(false);
        this.pendingWaveTimer = undefined;
        this.pendingWavePointer = undefined;
        this.touchMeta.clear();
        if (this.backButtonPointerId !== undefined) {
            this.backButtonPointerId = undefined;
            this.setBackButtonPressed(false);
        }
        if (this.isWaving) {
            this.stopWave();
        }
    }

    private handleMovement() {
        if (this.inputLocked) {
            this.player.setAccelerationX(0);
            if (this.player.anims.currentAnim?.key !== "player-idle") {
                this.player.play("player-idle", true);
            }
            return;
        }

        if (this.isWaving) {
            this.player.setAccelerationX(0);
            return;
        }

        const acceleration = 900;
        const jumpVelocity = -750;
        let moving = false;
        let direction = 0;
        if (this.cursors.left?.isDown) direction -= 1;
        if (this.cursors.right?.isDown) direction += 1;
        if (direction === 0) direction = Number(this.padHeld.right) - Number(this.padHeld.left);
        if (direction === 0) direction = this.touchDirection;

        if (direction !== 0) {
            this.player.setAccelerationX(direction === -1 ? -acceleration : acceleration);
            this.player.setFlipX(direction === -1);
            moving = true;
        } else {
            this.player.setAccelerationX(0);
        }

        const isGrounded = (this.player.body as Phaser.Physics.Arcade.Body).blocked.down;
        const keyboardJump = Boolean(this.cursors.up?.isDown);
        const padJump = this.padHeld.a || this.padHeld.up;
        const touchJump = this.touchJumpQueued;
        const jumpPressed = keyboardJump || padJump || touchJump;
        const initiatedJump = jumpPressed && isGrounded;
        if (initiatedJump) {
            this.player.setVelocityY(jumpVelocity);
            this.player.play("player-jump", true);
            if (touchJump) {
                this.touchJumpQueued = false;
            }
        } else if (touchJump && !keyboardJump && !padJump) {
            this.touchJumpQueued = false;
        }

        if (!isGrounded || initiatedJump) {
            if (this.player.anims.currentAnim?.key !== "player-jump") {
                this.player.play("player-jump", true);
            }
            return;
        }

        if (moving) {
            this.player.play("player-run", true);
        } else if (this.player.anims.currentAnim?.key !== "player-idle") {
            this.player.play("player-idle", true);
        }
    }

    private handleWaveInput() {
        if (this.touchWaveActive || this.inputLocked) {
            if (this.inputLocked && this.isWaving) {
                this.stopWave();
            }
            return;
        }

        const waveHeld = Boolean(this.waveKey?.isDown) || this.padHeld.b;
        if (waveHeld && !this.isWaving) {
            this.startWave();
        } else if (!waveHeld && this.isWaving) {
            this.stopWave();
        }
    }

    private startWave() {
        this.isWaving = true;
        this.player.setVelocityX(0);
        this.player.setAccelerationX(0);
        this.player.play("player-wave", true);
    }

    private stopWave() {
        this.isWaving = false;
        this.player.play("player-idle", true);
    }

    private onPlayerHitBlock(
        playerObj:
            | Phaser.Types.Physics.Arcade.GameObjectWithBody
            | Phaser.Physics.Arcade.Body
            | Phaser.Physics.Arcade.StaticBody
            | Phaser.Tilemaps.Tile,
        blockObj:
            | Phaser.Types.Physics.Arcade.GameObjectWithBody
            | Phaser.Physics.Arcade.Body
            | Phaser.Physics.Arcade.StaticBody
            | Phaser.Tilemaps.Tile,
    ) {
        const resolveGameObject = (
            target:
                | Phaser.Types.Physics.Arcade.GameObjectWithBody
                | Phaser.Physics.Arcade.Body
                | Phaser.Physics.Arcade.StaticBody
                | Phaser.Tilemaps.Tile,
        ): Phaser.GameObjects.GameObject | null => {
            if (target instanceof Phaser.Physics.Arcade.Body || target instanceof Phaser.Physics.Arcade.StaticBody) {
                return target.gameObject as Phaser.GameObjects.GameObject;
            }
            if (target instanceof Phaser.Tilemaps.Tile) {
                return target.tilemapLayer ?? null;
            }
            return target;
        };

        const player = resolveGameObject(playerObj);
        const block = resolveGameObject(blockObj);
        if (!player || !block) return;
        if (!(player instanceof Phaser.Physics.Arcade.Sprite)) return;
        if (!(block instanceof Phaser.Physics.Arcade.Image || block instanceof Phaser.Physics.Arcade.Sprite)) return;

        const playerBody = player.body as Phaser.Physics.Arcade.Body | undefined;
        if (!playerBody) return;

        const hitFromBelow = playerBody.touching.up || playerBody.blocked.up;
        if (!hitFromBelow) return;

        const isHit = block.getData("isHit");
        if (isHit) return;

        block.setData("isHit", true);

        const worldId = block.getData("worldId");
        const modalId = `${worldId}Modal`;
        const modal = document.getElementById(modalId);

        if (modal) {
            modal.classList.add("open");
        }

        this.time.delayedCall(1000, () => {
            block.setData("isHit", false);
        });
    }
}
