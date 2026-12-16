import { AfterViewInit, Component, ElementRef, NgZone, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FaceLandmarker, FilesetResolver, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import { forkJoin, Subscription } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { WardrobeItem } from '../../global/models/wardrobe-item.model';
import { SocketsService } from '../../global/services/sockets/sockets.service';

interface Point {
  x: number;
  y: number;
}

interface Lens {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}

interface SwipeGestureTrack {
  startX: number;
  startY: number;
  lastX: number;
  startedAt: number;
}

interface BagShape {
  x: number;
  y: number;
  width: number;
  height: number;
  strap: string;
}

interface MirrorItem {
  id: string;
  name: string;
  category: string;
  slot?: string;
  color: string;
  image: string;
  designer?: string;
  price?: string;
}

interface ArchiveOutfit {
  id: string;
  name: string;
  description?: string;
  garmentIds: string[];
  coverImage?: string;
}

interface ArchiveBoardItem {
  entityType: 'garment' | 'outfit' | 'look';
  entityId: string;
  position?: number;
}

interface ArchiveBoard {
  id: string;
  name: string;
  description?: string;
  coverImage?: string;
  itemIds?: string[];
  items?: ArchiveBoardItem[];
}

interface ArchiveLook {
  id: string;
  name: string;
  image: string;
  designer?: string;
  itemIds?: string[];
}

interface ArchiveSwipeEntry {
  id: string;
  name: string;
  type: 'garment' | 'outfit' | 'look';
  image: string;
  detail: string;
  items: WardrobeItem[];
}

type PendingArchiveSave =
  | { kind: 'item'; item: WardrobeItem }
  | { kind: 'outfit'; itemIds: string[]; name: string };

type ArchiveSaveDestination =
  | { type: 'archive' }
  | { type: 'outfits' }
  | { type: 'board'; board: ArchiveBoard };

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike extends ArrayLike<SpeechRecognitionAlternativeLike> {
  isFinal: boolean;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface SpeechRecognitionWindow extends Window {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

interface VoiceQuestion {
  prompt: string;
  onYes: () => void;
  onNo: () => void;
}

type OverlayKind = 'glasses' | 'top' | 'outerwear' | 'bottom' | 'dress' | 'shoes' | 'bag' | 'accessory';
type CameraZoomTarget = 'face' | 'upperBody' | 'waist' | 'arms' | 'legs' | 'shoes' | 'body';
type InformationPosition = 'left' | 'right' | 'top' | 'bottom';

const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm';
const SWIPE_DISTANCE = 0.13;
const SWIPE_MAX_DURATION = 1600;
const SWIPE_COOLDOWN = 1400;
const MENU_GESTURE_HOLD = 1000;
const VOICE_FOLLOW_UP_TIMEOUT = 30_000;
const WAKE_WORD_TIMEOUT = 30_000;
const VOICE_COMMAND_CONTINUATION_TIMEOUT = 15_000;
const VOICE_TRANSCRIPT_PAUSE = 1500;

@Component({
  selector: 'app-try-on',
  templateUrl: './try-on.component.html',
  styleUrls: ['./try-on.component.scss']
})
export class TryOnComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('cameraVideo') private cameraVideo?: ElementRef<HTMLVideoElement>;
  @ViewChild('cameraStage') private cameraStage?: ElementRef<HTMLDivElement>;

  itemName = '';
  itemId = '';
  itemCategory = '';
  itemColor = '';
  itemImage = '';
  selectedItems: MirrorItem[] = [];
  autoStart = false;
  cameraActive = false;
  cameraStarting = false;
  faceDetected = false;
  bodyDetected = false;
  saved = false;
  private likedItemIds = new Set<string>();
  private archiveItemIds = new Set<string>();
  voiceSupported = false;
  voiceListening = false;
  voiceStatus = 'Voice control starts when you enable the camera and microphone.';
  mirrorConnected = false;
  voiceQuestion: string | null = null;
  lastVoiceCommand = '';
  informationPanelOpen = true;
  informationPosition: InformationPosition = 'right';
  archivePanelOpen = false;
  archiveView: 'items' | 'outfits' | 'boards' | 'board' = 'items';
  archiveCategoryBrowseKind: OverlayKind | null = null;
  archiveCategoryBrowseLabel = '';
  categorySuggestionIndex = 0;
  archiveBoards: ArchiveBoard[] = [];
  archiveOutfits: ArchiveOutfit[] = [];
  activeArchiveOutfitId: string | null = null;
  archiveLooks: ArchiveLook[] = [];
  activeArchiveBoardId: string | null = null;
  recommendationPanelOpen = false;
  recommendationPreviewItem: MirrorItem | null = null;
  gestureFeedback = '';
  gestureHandDetected = false;
  raisedHandProgress = 0;
  recommendationIndex = -1;
  statusMessage = 'Enable the camera and microphone to start your try-on.';
  errorMessage = '';
  faceLandmarks: NormalizedLandmark[] = [];
  poseLandmarks: NormalizedLandmark[] = [];
  cameraZoomTarget: CameraZoomTarget | null = null;
  videoWidth = 1280;
  videoHeight = 720;

  private mediaStream: MediaStream | null = null;
  private cameraStopRequested = false;
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private animationFrame = 0;
  private lastVideoTime = -1;
  private lastDetectionTime = 0;
  private destroyed = false;
  private querySubscription?: Subscription;
  private archiveRefreshSubscription?: Subscription;
  private speechRecognition: SpeechRecognitionLike | null = null;
  private voiceRestartTimer: number | null = null;
  private voiceTranscriptTimer: number | null = null;
  private pendingVoiceTranscript = '';
  private lastVoiceCommandTimer: number | null = null;
  private initialVoiceCommand = '';
  private pendingVoiceQuestion: VoiceQuestion | null = null;
  private pendingVoiceResponseExpiresAt = 0;
  private pendingArchiveSave: PendingArchiveSave | null = null;
  private pendingArchiveSaveItemQuery: string | null = null;
  private pendingArchiveSaveDestinationCommand: string | null = null;
  private pendingArchiveSavePrompted = false;
  private pendingArchiveVoiceCommand: string | null = null;
  private pendingArchiveBoardCommand: string | null = null;
  private pendingCategoryBrowsePreview = false;
  private categoryCommitInProgress = false;
  private archiveCategoryOriginalItemId: string | null = null;
  private archiveCategoryBaseSelectedItems: MirrorItem[] = [];
  private archiveCategoryBaseConfirmedIds = new Set<string>();
  private pendingArchiveViewPreview: 'items' | 'outfits' | null = null;
  private pendingRecommendationQuery: string | null = null;
  private wakeWordExpiresAt = 0;
  private voiceCommandContinuationExpiresAt = 0;
  private archiveItems: WardrobeItem[] = [];
  private archiveItemsLoaded = false;
  private confirmedArchiveItemIds = new Set<string>();
  private savedLookKeys = new Set<string>();
  private suggestionItems: WardrobeItem[] = [];
  private swipeGestureTracks = new Map<number, SwipeGestureTrack>();
  private lastRecommendationSwipeAt = 0;
  archiveSwipeIndex = -1;
  private gestureFeedbackTimer: number | null = null;
  private raisedHandStartedAt: number | null = null;
  private raisedHandTriggered = false;

  constructor(
    private route: ActivatedRoute,
    private zone: NgZone,
    private http: HttpClient,
    private sockets: SocketsService
  ) {}

  ngOnInit(): void {
    this.migrateLegacyArchive();
    this.querySubscription = this.route.queryParamMap.subscribe(params => {
      this.itemName = params.get('name') ?? '';
      this.itemId = params.get('id') ?? '';
      this.itemCategory = params.get('category') ?? '';
      this.itemColor = params.get('color') ?? '';
      this.itemImage = params.get('image') ?? '';
      this.autoStart = params.get('autostart') === '1';
      this.initialVoiceCommand = params.get('voice') ?? '';
      this.selectedItems = this.itemName
        ? [{
            id: this.itemId,
            name: this.itemName,
            category: this.itemCategory,
            color: this.itemColor,
            image: this.itemImage
          }]
        : [];
      this.refreshSavedState();
    });
    this.voiceSupported = this.getSpeechRecognitionConstructor() !== null;
    if (!this.voiceSupported) {
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      this.statusMessage = 'Allow camera access to start your try-on.';
    }
    this.refreshArchiveItems();
    this.sockets.subscribe('mirror:state', (state: any) => {
      this.zone.run(() => { this.mirrorConnected = true; });
      if (!state || state.source !== 'mobile' || !Array.isArray(state.selectedItems)) return;
      this.zone.run(() => {
        this.selectedItems = state.selectedItems;
        this.statusMessage = 'Your look has been updated from your phone.';
        const current = this.selectedItems[this.selectedItems.length - 1];
        if (current) this.setCurrentItem(current);
        else this.clearCurrentItem();
        if (state.cameraRequested === false && !state.launch) {
          this.stopCamera();
          this.statusMessage = 'Mirror stopped from your phone.';
          return;
        }
        if ((state.cameraRequested || state.launch) && !this.cameraActive && !this.cameraStarting) void this.startCamera();
      });
    });
    this.sockets.subscribe('mirror:command', (command: any) => {
      if (typeof command?.text === 'string') this.zone.run(() => this.handleVoiceCommand(command.text));
      if (command?.action === 'launch') void this.zone.run(() => this.startCamera());
    });
    this.sockets.subscribe('archive:state', (state: any) => {
      this.zone.run(() => {
        this.savedLookKeys = new Set((state?.savedLooks || []).map((look: any) => look.key));
        this.refreshArchiveItems();
        this.refreshSavedState();
      });
    });
    this.sockets.subscribe('disconnect', () => this.zone.run(() => { this.mirrorConnected = false; }));
    this.sockets.subscribe('connect', () => this.zone.run(() => { this.mirrorConnected = true; }));
    this.sockets.publish('mirror:join', {});
  }

  ngAfterViewInit(): void {
    if (this.autoStart) {
      void this.startCamera();
    }
    if (this.initialVoiceCommand) {
      const command = this.initialVoiceCommand;
      this.initialVoiceCommand = '';
      window.setTimeout(() => this.zone.run(() => this.handleVoiceCommand(command)), 0);
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.querySubscription?.unsubscribe();
    this.archiveRefreshSubscription?.unsubscribe();
    if (this.voiceListening) this.stopVoiceControl();
    if (this.voiceRestartTimer !== null) {
      window.clearTimeout(this.voiceRestartTimer);
      this.voiceRestartTimer = null;
    }
    this.stopCamera();
    this.faceLandmarker?.close();
    this.poseLandmarker?.close();
  }

  overlayKindForItem(item: MirrorItem): OverlayKind {
    const name = item.name.toLowerCase();
    if (item.slot === 'glasses' || /glass|frame|sunglass|eyewear/.test(name)) {
      return 'glasses';
    }
    if (item.slot === 'lower' || /trouser|pants|jeans|skirt/.test(name)) return 'bottom';
    if (item.slot === 'outerwear' || /coat|jacket|outerwear/.test(name)) return 'outerwear';
    if (item.slot === 'dress' || /dress|gown/.test(name)) return 'dress';
    if (item.slot === 'shoes') return 'shoes';
    if (item.slot === 'bag') return 'bag';
    if (item.slot === 'accessory') return 'accessory';

    switch (item.category.toLowerCase()) {
      case 'clothing':
        return 'top';
      case 'shoes':
        return 'shoes';
      case 'bags':
        return 'bag';
      default:
        return 'accessory';
    }
  }

  private overlaySlotFor(item: MirrorItem): string {
    if (item.slot) return item.slot;
    const kind = this.overlayKindForItem(item);
    return kind;
  }

  get overlayItems(): MirrorItem[] {
    const priority: Record<OverlayKind, number> = {
      top: 0,
      outerwear: 1,
      bottom: 2,
      dress: 0,
      shoes: 3,
      bag: 4,
      accessory: 5,
      glasses: 6
    };
    const preview = this.recommendationPanelOpen ? this.recommendationPreviewItem : null;
    const items = preview
      ? [
          ...this.selectedItems.filter(selected =>
            !this.previewReplacesSelectedItem(selected, preview)
          ),
          preview
        ]
      : this.selectedItems;
    return [...items].sort((left, right) =>
      priority[this.overlayKindForItem(left)] - priority[this.overlayKindForItem(right)]
    );
  }

  private previewReplacesSelectedItem(selected: MirrorItem, preview: MirrorItem): boolean {
    const selectedSlots = this.bodySlotsForItem(selected);
    return this.bodySlotsForItem(preview).some(slot => selectedSlots.includes(slot));
  }

  private bodySlotsForItem(item: MirrorItem): string[] {
    const kind = this.overlayKindForItem(item);
    switch (kind) {
      case 'top':
        return ['upper'];
      case 'bottom':
        return ['lower'];
      case 'dress':
        return ['upper', 'lower'];
      case 'outerwear':
        return ['outerwear'];
      default:
        return [kind];
    }
  }

  trackMirrorItem(_index: number, item: MirrorItem): string {
    return item.id;
  }

  isLiked(itemId: string): boolean {
    return this.likedItemIds.has(String(itemId));
  }

  isInArchive(itemId: string): boolean {
    return this.archiveItemIds.has(String(itemId));
  }

  toggleItemLike(item: MirrorItem): void {
    if (!item.id) {
      this.statusMessage = 'This piece cannot be added to your archive yet.';
      return;
    }
    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    const active = !this.isLiked(item.id);
    this.http.post<any>(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}/likes/${encodeURIComponent(item.id)}`, { active })
      .subscribe({
        next: state => this.zone.run(() => {
          this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
          this.archiveItemIds = new Set([
            ...(state?.likedIds || []),
            ...(state?.savedItemIds || []),
            ...(state?.wardrobeItemIds || [])
          ].map((id: unknown) => String(id)));
          this.archiveItems = this.archiveItems.map(archiveItem => ({
            ...archiveItem,
            saved: this.archiveItemIds.has(String(archiveItem.id))
          }));
          this.sockets.publish('archive:state:update', { userId, state });
          this.statusMessage = active ? `${item.name} added to your archive.` : `${item.name} removed from your liked archive.`;
          this.voiceStatus = active ? `${item.name} added to your archive.` : `${item.name} removed from your archive.`;
        }),
        error: () => this.zone.run(() => {
          this.statusMessage = `Could not update ${item.name} in your archive.`;
        })
      });
  }

  get viewBox(): string {
    return `0 0 ${this.videoWidth} ${this.videoHeight}`;
  }

  get cameraZoomLabel(): string {
    switch (this.cameraZoomTarget) {
      case 'face': return 'FACE';
      case 'upperBody': return 'UPPER BODY';
      case 'waist': return 'WAIST';
      case 'arms': return 'ARMS';
      case 'legs': return 'LEGS';
      case 'shoes': return 'SHOES';
      case 'body': return 'BODY';
      default: return '';
    }
  }

  get cameraTransform(): string {
    if (!this.cameraZoomTarget) return 'scaleX(-1)';

    const point = this.cameraZoomCenter();
    const stage = this.cameraStage?.nativeElement;
    const stageWidth = stage?.clientWidth ?? 0;
    const stageHeight = stage?.clientHeight ?? 0;
    let x = point.x / this.videoWidth;
    let y = point.y / this.videoHeight;
    if (stageWidth > 0 && stageHeight > 0) {
      const coverScale = Math.max(stageWidth / this.videoWidth, stageHeight / this.videoHeight);
      const cropX = (this.videoWidth * coverScale - stageWidth) / 2;
      const cropY = (this.videoHeight * coverScale - stageHeight) / 2;
      x = (point.x * coverScale - cropX) / stageWidth;
      y = (point.y * coverScale - cropY) / stageHeight;
    }
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
    const scale = this.cameraZoomTarget === 'body' ? 1.4 : 2.2;
    const translateX = scale * (x - 0.5) * 100;
    const translateY = -scale * (y - 0.5) * 100;

    return `translate(${translateX}%, ${translateY}%) scale(${scale}) scaleX(-1)`;
  }

  overlayColorFor(itemColor: string): string {
    const color = itemColor.toLowerCase();
    if (/ivory|white|cream/.test(color)) {
      return '#e8e1d5';
    }
    if (/pistachio/.test(color)) {
      return '#b8cc59';
    }
    if (/sage/.test(color)) {
      return '#91a681';
    }
    if (/forest/.test(color)) {
      return '#275343';
    }
    if (/olive|green|pistachio/.test(color)) {
      return '#687452';
    }
    if (/navy|midnight|blue/.test(color)) {
      return '#35445d';
    }
    if (/black|brown|espresso/.test(color)) {
      return '#483b35';
    }
    return '#a77d68';
  }

  get leftLens(): Lens | null {
    return this.createLens(33, 133);
  }

  get rightLens(): Lens | null {
    return this.createLens(362, 263);
  }

  get glassesBridge(): string {
    const innerLeft = this.facePoint(133);
    const innerRight = this.facePoint(362);
    if (!innerLeft || !innerRight) {
      return '';
    }
    return `M ${innerLeft.x} ${innerLeft.y} Q ${(innerLeft.x + innerRight.x) / 2} ${Math.min(innerLeft.y, innerRight.y) - 5} ${innerRight.x} ${innerRight.y}`;
  }

  get upperBodyPolygon(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    const leftHip = this.posePoint(23);
    const rightHip = this.posePoint(24);
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) {
      return '';
    }

    const leftElbow = this.posePoint(13);
    const rightElbow = this.posePoint(14);
    const bodyWidth = Math.abs(rightShoulder.x - leftShoulder.x);
    const leftSleeve = leftElbow ?? { x: leftShoulder.x - bodyWidth * 0.12, y: leftShoulder.y + bodyWidth * 0.28 };
    const rightSleeve = rightElbow ?? { x: rightShoulder.x + bodyWidth * 0.12, y: rightShoulder.y + bodyWidth * 0.28 };
    return this.asPoints([
      leftShoulder,
      leftSleeve,
      { x: leftHip.x, y: leftHip.y + bodyWidth * 0.08 },
      { x: rightHip.x, y: rightHip.y + bodyWidth * 0.08 },
      rightSleeve,
      rightShoulder
    ]);
  }

  get outerwearPolygon(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    const leftHip = this.posePoint(23);
    const rightHip = this.posePoint(24);
    if (!leftShoulder || !rightShoulder || !leftHip || !rightHip) return '';
    const width = Math.abs(rightShoulder.x - leftShoulder.x);
    const leftElbow = this.posePoint(13) ?? { x: leftShoulder.x - width * .16, y: leftShoulder.y + width * .3 };
    const rightElbow = this.posePoint(14) ?? { x: rightShoulder.x + width * .16, y: rightShoulder.y + width * .3 };
    return this.asPoints([
      { x: leftShoulder.x - width * .08, y: leftShoulder.y }, leftElbow,
      { x: leftHip.x - width * .1, y: leftHip.y + width * .08 },
      { x: rightHip.x + width * .1, y: rightHip.y + width * .08 }, rightElbow,
      { x: rightShoulder.x + width * .08, y: rightShoulder.y }
    ]);
  }

  get dressPolygon(): string {
    const shoulderLeft = this.posePoint(11);
    const shoulderRight = this.posePoint(12);
    const hipLeft = this.posePoint(23);
    const hipRight = this.posePoint(24);
    const kneeLeft = this.posePoint(25);
    const kneeRight = this.posePoint(26);
    if (!shoulderLeft || !shoulderRight || !hipLeft || !hipRight || !kneeLeft || !kneeRight) {
      return '';
    }

    const width = Math.abs(shoulderRight.x - shoulderLeft.x);
    return this.asPoints([
      shoulderLeft,
      shoulderRight,
      { x: hipRight.x + width * 0.12, y: hipRight.y },
      { x: kneeRight.x + width * 0.2, y: kneeRight.y },
      { x: kneeLeft.x - width * 0.2, y: kneeLeft.y },
      { x: hipLeft.x - width * 0.12, y: hipLeft.y }
    ]);
  }

  get lowerBodyPolygon(): string {
    const hipLeft = this.posePoint(23);
    const hipRight = this.posePoint(24);
    const kneeLeft = this.posePoint(25);
    const kneeRight = this.posePoint(26);
    const ankleLeft = this.posePoint(27) ?? this.posePoint(29);
    const ankleRight = this.posePoint(28) ?? this.posePoint(30);
    if (!hipLeft || !hipRight || !kneeLeft || !kneeRight || !ankleLeft || !ankleRight) return '';
    const width = Math.abs(hipRight.x - hipLeft.x);
    return this.asPoints([
      { x: hipLeft.x - width * 0.06, y: hipLeft.y },
      { x: kneeLeft.x - width * 0.16, y: kneeLeft.y },
      { x: ankleLeft.x - width * 0.1, y: ankleLeft.y },
      { x: ankleRight.x + width * 0.1, y: ankleRight.y },
      { x: kneeRight.x + width * 0.16, y: kneeRight.y },
      { x: hipRight.x + width * 0.06, y: hipRight.y }
    ]);
  }

  get leftShoe(): Point | null {
    return this.posePoint(31) ?? this.posePoint(29) ?? this.posePoint(27);
  }

  get rightShoe(): Point | null {
    return this.posePoint(32) ?? this.posePoint(30) ?? this.posePoint(28);
  }

  get bagShape(): BagShape | null {
    const shoulder = this.posePoint(12);
    const hip = this.posePoint(24);
    const otherShoulder = this.posePoint(11);
    if (!shoulder || !hip || !otherShoulder) {
      return null;
    }

    const width = Math.max(55, Math.abs(shoulder.x - otherShoulder.x) * 0.38);
    const height = width * 0.78;
    const x = hip.x + width * 0.25;
    const y = hip.y - height * 0.35;
    return {
      x,
      y,
      width,
      height,
      strap: `M ${shoulder.x} ${shoulder.y} Q ${x + width * 0.1} ${shoulder.y + height * 0.15} ${x + width * 0.5} ${y}`
    };
  }

  get necklacePath(): string {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    if (!leftShoulder || !rightShoulder) {
      return '';
    }

    const centerX = (leftShoulder.x + rightShoulder.x) / 2;
    const centerY = (leftShoulder.y + rightShoulder.y) / 2;
    const drop = Math.abs(rightShoulder.x - leftShoulder.x) * 0.22;
    return `M ${leftShoulder.x + 10} ${leftShoulder.y + 8} Q ${centerX} ${centerY + drop} ${rightShoulder.x - 10} ${rightShoulder.y + 8}`;
  }

  get necklacePendant(): Point | null {
    const leftShoulder = this.posePoint(11);
    const rightShoulder = this.posePoint(12);
    if (!leftShoulder || !rightShoulder) {
      return null;
    }

    return {
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2 + Math.abs(rightShoulder.x - leftShoulder.x) * 0.22
    };
  }

  get myArchiveItems(): WardrobeItem[] {
    return this.archiveItems.filter(item => this.archiveItemIds.has(String(item.id)));
  }

  get displayedArchiveItems(): WardrobeItem[] {
    if (!this.archiveCategoryBrowseKind) return this.myArchiveItems;
    return this.myArchiveItems.filter(item =>
      String(item.id) !== this.archiveCategoryOriginalItemId
      && this.overlayKindForItem(this.toMirrorItem(item)) === this.archiveCategoryBrowseKind
    );
  }

  get categorySuggestionEntries(): ArchiveSwipeEntry[] {
    const kind = this.archiveCategoryBrowseKind;
    if (!kind) return [];
    return this.myArchiveItems
      .filter(item => String(item.id) !== this.archiveCategoryOriginalItemId
        && this.overlayKindForItem(this.toMirrorItem(item)) === kind)
      .map(item => ({
        id: `category:${item.id}`,
        name: item.name,
        type: 'garment' as const,
        image: item.image,
        detail: `${item.designer || 'THE ARCHIVE'} · ${item.category}`,
        items: [item]
      }));
  }

  get activeArchiveBoard(): ArchiveBoard | undefined {
    return this.archiveBoards.find(board => board.id === this.activeArchiveBoardId);
  }

  get archiveSwipeEntries(): ArchiveSwipeEntry[] {
    if (this.archiveView === 'board') {
      const board = this.activeArchiveBoard;
      if (!board) return [];
      const boardItems = board.items?.length
        ? board.items
        : (board.itemIds || []).map((entityId, position) => ({
          entityType: this.archiveOutfits.some(outfit => outfit.id === entityId)
            ? 'outfit' as const
            : this.archiveItems.some(item => String(item.id) === entityId) ? 'garment' as const : 'look' as const,
          entityId,
          position
        }));
      return [...boardItems]
        .sort((left, right) => (left.position || 0) - (right.position || 0))
        .map(item => this.resolveArchiveBoardItem(item))
        .filter((entry): entry is ArchiveSwipeEntry => entry !== null);
    }

    if (this.archiveView === 'outfits') {
      return this.archiveOutfits.map(outfit => {
        const items = this.archiveItemsForIds(outfit.garmentIds);
        return {
          id: `outfit:${outfit.id}`,
          name: outfit.name,
          type: 'outfit' as const,
          image: this.archiveImage(outfit.coverImage) || items[0]?.image || '',
          detail: `${items.length} ${items.length === 1 ? 'piece' : 'pieces'}`,
          items
        };
      });
    }

    if (this.archiveView !== 'items') return [];

    return this.displayedArchiveItems.map(item => ({
      id: `garment:${item.id}`,
      name: item.name,
      type: 'garment',
      image: item.image,
      detail: `${item.designer || 'THE ARCHIVE'} · ${item.category}`,
      items: [item]
    }));
  }

  archiveEntryIsSelected(entry: ArchiveSwipeEntry): boolean {
    return entry.items.length > 0
      && entry.items.every(item => this.isArchiveItemSelected(item));
  }

  openArchiveView(view: 'items' | 'outfits' | 'boards'): void {
    if (this.categoryCommitInProgress) return;
    this.endCategoryBrowse();
    this.clearUnconfirmedArchivePreview();
    this.archiveView = view;
    this.activeArchiveBoardId = null;
    this.activeArchiveOutfitId = null;
    this.archiveSwipeIndex = -1;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingArchiveViewPreview = null;
    if (view === 'items' || view === 'outfits') {
      if (this.archiveItemsLoaded) {
        if (!this.previewInitialArchiveEntry()) {
          this.voiceStatus = view === 'items'
            ? 'Your archive has no saved pieces yet.'
            : 'You do not have any saved outfits yet.';
          this.speak(this.voiceStatus);
        }
      } else {
        this.pendingArchiveViewPreview = view;
      }
    }
  }

  openArchiveBoard(board: ArchiveBoard): void {
    if (this.categoryCommitInProgress) return;
    this.endCategoryBrowse();
    this.clearUnconfirmedArchivePreview();
    this.closeRecommendations();
    this.archivePanelOpen = true;
    this.archiveView = 'board';
    this.activeArchiveBoardId = board.id;
    this.activeArchiveOutfitId = null;
    this.archiveSwipeIndex = -1;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingArchiveViewPreview = null;
    if (this.archiveSwipeEntries.some(entry => entry.items.length > 0)) {
      this.previewInitialArchiveEntry();
    } else {
      this.voiceStatus = `${board.name} has no available items to preview. Add pieces or outfits to it in My archive on your phone.`;
      this.speak(this.voiceStatus);
    }
  }

  selectArchiveEntry(entry: ArchiveSwipeEntry, index: number): void {
    if (entry.items.length === 0) {
      this.voiceStatus = `${entry.name} has no garments available to try on.`;
      this.speak(this.voiceStatus);
      return;
    }
    this.archiveSwipeIndex = index;
    this.activeArchiveOutfitId = entry.type === 'outfit' ? entry.id.replace(/^outfit:/, '') : null;
    const entryIds = new Set(entry.items.map(item => String(item.id)));
    const alreadySelected = entry.items.every(item => this.isArchiveItemSelected(item));
    if (alreadySelected) {
      this.activeArchiveOutfitId = null;
      entryIds.forEach(id => this.confirmedArchiveItemIds.delete(id));
      this.selectedItems = this.selectedItems.filter(item => !entryIds.has(String(item.id)));
      this.refreshCurrentItemAfterArchiveChange();
      this.voiceStatus = `Removed ${entry.name} from your look.`;
      this.statusMessage = this.voiceStatus;
      this.publishMirrorState();
      return;
    }

    this.previewArchiveEntry(entry, false);
    entryIds.forEach(id => this.confirmedArchiveItemIds.add(id));
    this.voiceStatus = `Added ${entry.name} to your look.`;
    this.statusMessage = this.voiceStatus;
    this.publishMirrorState();
    if (!this.cameraActive && !this.cameraStarting) void this.startCamera();
  }

  private previewArchiveEntry(entry: ArchiveSwipeEntry, publish = true): void {
    const replacesWholeLook = entry.type === 'outfit' || entry.type === 'look';
    if (replacesWholeLook) {
      const entryIds = new Set(entry.items.map(item => String(item.id)));
      this.confirmedArchiveItemIds.forEach(id => {
        if (!entryIds.has(id)) this.confirmedArchiveItemIds.delete(id);
      });
      this.selectedItems = [];
    }

    const browseItemIds = new Set(
      this.archiveSwipeEntries.flatMap(candidate => candidate.items.map(item => String(item.id)))
    );
    this.selectedItems = this.selectedItems.filter(item =>
      !browseItemIds.has(String(item.id))
      || this.confirmedArchiveItemIds.has(String(item.id))
    );

    for (const item of entry.items) {
      if (this.selectedItems.some(selected => String(selected.id) === String(item.id))) continue;
      const mirrorItem = this.toMirrorItem(item);
      const slot = this.overlaySlotFor(mirrorItem);
      this.selectedItems = [
        ...this.selectedItems.filter(selected =>
          this.confirmedArchiveItemIds.has(String(selected.id))
          || this.overlaySlotFor(selected) !== slot
        ),
        mirrorItem
      ];
    }

    const currentItem = entry.items[entry.items.length - 1];
    if (currentItem) this.setCurrentItem(this.toMirrorItem(currentItem));
    if (publish) this.publishMirrorState();
  }

  private previewInitialArchiveEntry(): boolean {
    const index = this.archiveSwipeEntries.findIndex(entry => entry.items.length > 0);
    if (index < 0) return false;
    this.previewArchiveEntryAt(index);
    return true;
  }

  private previewArchiveEntryAt(index: number): void {
    const entry = this.archiveSwipeEntries[index];
    if (!entry || entry.items.length === 0) return;

    this.archiveSwipeIndex = index;
    this.activeArchiveOutfitId = entry.type === 'outfit' ? entry.id.replace(/^outfit:/, '') : null;
    const previouslySelectedItems = [...this.selectedItems];
    const previouslyConfirmedIds = new Set(this.confirmedArchiveItemIds);
    const replacesWholeLook = entry.type === 'outfit' || entry.type === 'look';
    this.previewArchiveEntry(entry);
    const entryItemIds = entry.items.map(item => String(item.id));
    const description = entry.type === 'outfit' ? `the outfit ${entry.name}` : entry.name;

    if (entryItemIds.some(id => !previouslyConfirmedIds.has(id))) {
      this.askVoiceQuestion(
        `Would you like to keep ${description} in your look? Say “keep it on” to keep it, or swipe right to try another item.`,
        () => {
          entryItemIds.forEach(id => this.confirmedArchiveItemIds.add(id));
          this.voiceStatus = `Keeping ${description} in your look. Say “remove ${entry.name}” to take it off.`;
          this.speak(this.voiceStatus);
        },
        () => {
          if (replacesWholeLook) {
            this.selectedItems = previouslySelectedItems;
            this.confirmedArchiveItemIds = new Set(previouslyConfirmedIds);
            this.refreshCurrentItemAfterArchiveChange();
            this.publishMirrorState();
            this.voiceStatus = `Skipped ${entry.name}. Your previous look has been restored.`;
            this.speak(this.voiceStatus);
            return;
          }
          const rejectedIds = new Set(entryItemIds.filter(id => !previouslyConfirmedIds.has(id)));
          this.selectedItems = this.selectedItems.filter(item => !rejectedIds.has(String(item.id)));
          rejectedIds.forEach(id => this.confirmedArchiveItemIds.delete(id));
          this.refreshCurrentItemAfterArchiveChange();
          this.publishMirrorState();
          this.voiceStatus = `Skipped ${entry.name}. Swipe right to try another item.`;
          this.speak(this.voiceStatus);
        }
      );
    } else {
      this.voiceStatus = `${entry.name} is already in your look. Swipe right to preview another item.`;
      this.speak(this.voiceStatus);
    }

    this.setGestureFeedback(`Trying on ${entry.name}`);
  }

  private clearUnconfirmedArchivePreview(): void {
    if (!this.archivePanelOpen) return;

    const previewIds = new Set(
      this.archiveSwipeEntries.flatMap(entry => entry.items.map(item => String(item.id)))
    );
    const removedIds = new Set(
      this.selectedItems
        .filter(item => previewIds.has(String(item.id)) && !this.confirmedArchiveItemIds.has(String(item.id)))
        .map(item => String(item.id))
    );
    if (removedIds.size === 0) return;

    this.selectedItems = this.selectedItems.filter(item => !removedIds.has(String(item.id)));
    this.refreshCurrentItemAfterArchiveChange();
    this.publishMirrorState();
  }

  private setGestureFeedback(message: string): void {
    this.gestureFeedback = message;
    if (this.gestureFeedbackTimer !== null) {
      window.clearTimeout(this.gestureFeedbackTimer);
    }
    this.gestureFeedbackTimer = window.setTimeout(() => {
      this.gestureFeedback = '';
      this.gestureFeedbackTimer = null;
    }, 2400);
  }

  private refreshCurrentItemAfterArchiveChange(): void {
    const currentItem = this.selectedItems[this.selectedItems.length - 1];
    if (currentItem) this.setCurrentItem(currentItem);
    else this.clearCurrentItem();
  }

  get recommendedArchiveItems(): WardrobeItem[] {
    return this.suggestionItems.slice(0, 4);
  }

  private get lookKey(): string {
    return `look-${this.selectedItems.map(item => item.id).sort().join('-')}`.toLowerCase();
  }

  isArchiveItemSelected(item: WardrobeItem): boolean {
    return this.selectedItems.some(selected => selected.id === String(item.id));
  }

  isRecommendationOnMirror(item: WardrobeItem): boolean {
    return this.isArchiveItemSelected(item)
      || this.recommendationPreviewItem?.id === String(item.id);
  }

  selectArchiveItem(item: WardrobeItem): void {
    if (this.archiveCategoryBrowseKind) {
      const categoryIndex = this.categorySuggestionEntries.findIndex(entry =>
        String(entry.items[0]?.id) === String(item.id)
      );
      if (categoryIndex >= 0) this.previewCategoryEntryAt(categoryIndex);
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    const archiveIndex = this.myArchiveItems.findIndex(
      archiveItem => String(archiveItem.id) === String(item.id)
    );
    if (archiveIndex >= 0) {
      this.archiveSwipeIndex = archiveIndex;
    }
    this.suggestionItems = this.suggestionItems.filter(
      suggestion => String(suggestion.id) !== String(item.id)
    );
    const recommendationIndex = this.recommendedArchiveItems.findIndex(
      recommendation => String(recommendation.id) === String(item.id)
    );
    if (recommendationIndex >= 0) {
      this.recommendationIndex = recommendationIndex;
    }
    if (this.isArchiveItemSelected(item)) {
      this.confirmedArchiveItemIds.delete(String(item.id));
      this.removeItemFromLook(String(item.id));
      this.statusMessage = `Removed ${item.name} from your look.`;
      this.voiceStatus = `Removed ${item.name} from the mirror.`;
      this.publishMirrorState();
      return;
    }

    this.selectItem(item);
    if (archiveIndex >= 0) {
      this.confirmedArchiveItemIds.add(String(item.id));
    }
    this.statusMessage = this.cameraActive
      ? `Trying on ${item.name}.`
      : `Added ${item.name}. Enable the camera or say “turn on camera” to try it on.`;
    this.voiceStatus = `Added ${item.name} to your look.`;
    this.publishMirrorState();
    if (!this.cameraActive && !this.cameraStarting) void this.startCamera();
  }

  async startCamera(): Promise<void> {
    if (this.cameraStarting) {
      return;
    }

    this.cameraStarting = true;
    this.cameraStopRequested = false;
    this.errorMessage = '';
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This page must be open on HTTPS or localhost to access the webcam.');
      }

      if (!this.mediaStream) {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: this.voiceSupported,
          video: {
            facingMode: 'user',
            width: { ideal: 1280 },
            height: { ideal: 720 }
          }
        });
        if (this.destroyed || this.cameraStopRequested) {
          stream.getTracks().forEach(track => track.stop());
          this.cameraStarting = false;
          return;
        }
        if (this.voiceSupported) {
          // SpeechRecognition captures audio separately; this track only obtains microphone permission.
          stream.getAudioTracks().forEach(track => track.stop());
        }
        this.mediaStream = stream;
      }

      const video = this.cameraVideo?.nativeElement;
      if (!video) {
        throw new Error('The video area is not ready yet. Reload the page and try again.');
      }

      video.srcObject = this.mediaStream;
      await video.play();
      await this.waitForVideoSize(video);
      if (this.destroyed || this.cameraStopRequested) {
        this.cameraStarting = false;
        return;
      }
      this.videoWidth = video.videoWidth;
      this.videoHeight = video.videoHeight;
      this.cameraActive = true;
      this.publishMirrorState(true);
      this.startVoiceControl();
      this.statusMessage = 'Loading face and body tracking…';
      await this.initializeLandmarkers();
      if (this.destroyed || this.cameraStopRequested) {
        this.faceLandmarker?.close();
        this.poseLandmarker?.close();
        this.faceLandmarker = null;
        this.poseLandmarker = null;
        this.cameraStarting = false;
        return;
      }
      this.statusMessage = this.selectedItems.length > 0
        ? 'Face the camera; the try-on follows your movements.'
        : 'Choose an item from your archive to preview it.';
      if (this.voiceListening) {
        this.voiceStatus = 'Listening for voice commands. Start each command with “mirror”.';
      }
      this.cameraStarting = false;
      this.zone.runOutsideAngular(() => this.detectFrame());
    } catch (error) {
      this.cameraStarting = false;
      this.errorMessage = this.describeCameraError(error);
      this.statusMessage = 'The camera could not start.';
      if (this.voiceSupported) {
        this.voiceStatus = this.errorMessage;
        if (this.voiceListening) this.speak(this.voiceStatus);
      }
    }
  }

  private endCategoryBrowse(): void {
    if (!this.archiveCategoryBrowseKind || this.categoryCommitInProgress) return;
    this.selectedItems = [...this.archiveCategoryBaseSelectedItems];
    this.confirmedArchiveItemIds = new Set(this.archiveCategoryBaseConfirmedIds);
    this.archiveCategoryBrowseKind = null;
    this.archiveCategoryBrowseLabel = '';
    this.archiveCategoryOriginalItemId = null;
    this.archiveCategoryBaseSelectedItems = [];
    this.archiveCategoryBaseConfirmedIds.clear();
    this.pendingCategoryBrowsePreview = false;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.refreshCurrentItemAfterArchiveChange();
    this.publishMirrorState();
  }

  stopCamera(): void {
    if (this.voiceListening) this.stopVoiceControl();
    this.cameraStopRequested = true;
    this.cameraStarting = false;
    this.cameraActive = false;
    if (this.animationFrame) {
      cancelAnimationFrame(this.animationFrame);
      this.animationFrame = 0;
    }
    this.mediaStream?.getTracks().forEach(track => track.stop());
    this.mediaStream = null;
    const video = this.cameraVideo?.nativeElement;
    if (video) {
      video.srcObject = null;
    }
    this.faceLandmarks = [];
    this.poseLandmarks = [];
    this.swipeGestureTracks.clear();
    this.lastRecommendationSwipeAt = 0;
    this.gestureHandDetected = false;
    this.raisedHandStartedAt = null;
    this.raisedHandTriggered = false;
    this.raisedHandProgress = 0;
    this.faceDetected = false;
    this.bodyDetected = false;
    if (this.gestureFeedbackTimer !== null) {
      window.clearTimeout(this.gestureFeedbackTimer);
      this.gestureFeedbackTimer = null;
    }
    this.gestureFeedback = '';
    this.statusMessage = 'Camera stopped.';
    this.publishMirrorState(false);
  }

  private startVoiceControl(): void {
    if (!this.voiceSupported) {
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      return;
    }
    if (this.voiceListening) {
      return;
    }

    if (!this.speechRecognition) {
      this.speechRecognition = this.createSpeechRecognition();
    }
    if (!this.speechRecognition) {
      this.voiceSupported = false;
      this.voiceStatus = 'Voice recognition is not supported in this browser. Try Chrome or Edge.';
      return;
    }

    try {
      this.voiceListening = true;
      this.speechRecognition.start();
      this.voiceStatus = 'Listening for voice commands. Start each command with “mirror”.';
    } catch (error) {
      this.voiceListening = false;
      this.mediaStream?.getAudioTracks().forEach(track => track.stop());
      this.voiceStatus = `Could not start voice recognition: ${this.describeError(error)}`;
    }
  }

  toggleInformationPanel(): void {
    this.informationPanelOpen = !this.informationPanelOpen;
  }

  saveLook(): void {
    if (this.selectedItems.length === 0 || !this.itemImage) {
      this.statusMessage = 'Open an item from your archive before saving a look.';
      return;
    }

    this.sockets.publish('archive:save-look', {
      userId: localStorage.getItem('the-archive-user-id') || 'default',
      itemIds: this.selectedItems.map(item => item.id)
    });
    this.saved = true;
    this.statusMessage = 'Look saved to your archive.';
  }

  resetLook(): void {
    this.selectedItems = [];
    this.confirmedArchiveItemIds.clear();
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.archiveSwipeIndex = -1;
    this.clearCurrentItem();
    this.publishMirrorState(false);
    this.statusMessage = 'Select a look on your phone to begin.';
  }

  private async initializeLandmarkers(): Promise<void> {
    const vision = await FilesetResolver.forVisionTasks(WASM_URL);
    try {
      this.faceLandmarker = await this.createFaceLandmarker(vision, 'GPU');
      this.poseLandmarker = await this.createPoseLandmarker(vision, 'GPU');
    } catch (gpuError) {
      this.faceLandmarker?.close();
      this.poseLandmarker?.close();
      this.faceLandmarker = null;
      this.poseLandmarker = null;
      this.statusMessage = 'Hardware acceleration is unavailable; switching to compatibility mode.';
      try {
        this.faceLandmarker = await this.createFaceLandmarker(vision, 'CPU');
        this.poseLandmarker = await this.createPoseLandmarker(vision, 'CPU');
      } catch (cpuError) {
        throw new Error(`Tracking failed (GPU: ${this.describeError(gpuError)}; CPU: ${this.describeError(cpuError)}).`);
      }
    }
  }

  private getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
    const speechWindow = window as SpeechRecognitionWindow;
    return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null;
  }

  private createSpeechRecognition(): SpeechRecognitionLike | null {
    const Recognition = this.getSpeechRecognitionConstructor();
    if (!Recognition) {
      return null;
    }

    const recognition = new Recognition();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.onresult = event => {
      const firstChangedResult = Number.isInteger(event.resultIndex)
        ? event.resultIndex
        : Math.max(0, event.results.length - 1);
      for (let index = firstChangedResult; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcript = result?.[0]?.transcript.trim();
        if (transcript) {
          if (result.isFinal) {
            this.queueVoiceTranscript(transcript);
          } else if (this.hasWakeWord(transcript)) {
            this.zone.run(() => this.noteWakeWordDetected());
          }
        }
      }
    };
    recognition.onerror = event => {
      this.zone.run(() => {
        if (event.error === 'no-speech' && this.voiceListening) {
          this.voiceStatus = 'I did not hear a command. Start with “mirror” when ready.';
          return;
        }
        if ((event.error === 'network' || event.error === 'aborted') && this.voiceListening) {
          this.voiceStatus = 'Voice recognition was interrupted. Reconnecting…';
          this.scheduleVoiceRecognitionRestart(recognition);
          return;
        }
        this.voiceListening = false;
        this.voiceStatus = this.describeVoiceError(event.error);
      });
    };
    recognition.onend = () => {
      this.zone.run(() => {
        if (this.voiceListening && !this.destroyed) {
          this.scheduleVoiceRecognitionRestart(recognition, 250);
          return;
        }
        this.voiceListening = false;
        if (this.voiceStatus.startsWith('Listening')) {
          this.voiceStatus = 'Voice control stopped.';
        }
      });
    };
    return recognition;
  }

  private stopVoiceControl(): void {
    if (this.voiceListening) {
      this.speechRecognition?.stop();
    }
    this.voiceListening = false;
    this.wakeWordExpiresAt = 0;
    this.voiceCommandContinuationExpiresAt = 0;
    this.pendingVoiceResponseExpiresAt = 0;
    this.lastVoiceCommand = '';
    if (this.lastVoiceCommandTimer !== null) {
      window.clearTimeout(this.lastVoiceCommandTimer);
      this.lastVoiceCommandTimer = null;
    }
    this.pendingVoiceTranscript = '';
    if (this.voiceTranscriptTimer !== null) {
      window.clearTimeout(this.voiceTranscriptTimer);
      this.voiceTranscriptTimer = null;
    }
    if (this.voiceRestartTimer !== null) {
      window.clearTimeout(this.voiceRestartTimer);
      this.voiceRestartTimer = null;
    }
  }

  private queueVoiceTranscript(transcript: string): void {
    this.pendingVoiceTranscript = `${this.pendingVoiceTranscript} ${transcript}`.trim();
    if (this.voiceTranscriptTimer !== null) window.clearTimeout(this.voiceTranscriptTimer);
    this.voiceTranscriptTimer = window.setTimeout(() => {
      const combinedTranscript = this.pendingVoiceTranscript;
      this.pendingVoiceTranscript = '';
      this.voiceTranscriptTimer = null;
      if (combinedTranscript) this.zone.run(() => this.handleRecognizedVoice(combinedTranscript));
    }, VOICE_TRANSCRIPT_PAUSE);
  }

  private scheduleVoiceRecognitionRestart(recognition: SpeechRecognitionLike, delay = 1500): void {
    if (this.voiceRestartTimer !== null || !this.voiceListening || this.destroyed) {
      return;
    }
    this.voiceRestartTimer = window.setTimeout(() => {
      this.voiceRestartTimer = null;
      if (!this.voiceListening || this.destroyed) return;
      try {
        recognition.start();
        this.voiceStatus = 'Listening for voice commands. Start each command with “mirror”.';
      } catch (error) {
        if (this.describeError(error).includes('already started')) {
          this.scheduleVoiceRecognitionRestart(recognition, 500);
          return;
        }
        this.voiceListening = false;
        this.voiceStatus = `Could not continue voice recognition: ${this.describeError(error)}`;
      }
    }, delay);
    this.voiceStatus = 'Voice control stopped.';
  }

  private handleRecognizedVoice(transcript: string): void {
    const wakeWordMatch = this.getWakeWordMatch(transcript);
    if (wakeWordMatch) {
      const command = (wakeWordMatch[1] || '').trim();
      if (!command) {
        this.lastVoiceCommand = '';
        this.wakeWordExpiresAt = Date.now() + WAKE_WORD_TIMEOUT;
        this.voiceCommandContinuationExpiresAt = 0;
        this.voiceStatus = 'Wake word heard. Say your command now.';
        return;
      }
      this.wakeWordExpiresAt = 0;
      this.voiceCommandContinuationExpiresAt = Date.now() + VOICE_COMMAND_CONTINUATION_TIMEOUT;
      this.handleVoiceCommand(command, transcript);
      return;
    }

    if (
      Date.now() <= this.pendingVoiceResponseExpiresAt
      && (this.pendingArchiveSave || this.pendingVoiceQuestion)
    ) {
      this.pendingVoiceResponseExpiresAt = 0;
      this.handleVoiceCommand(transcript, transcript);
      return;
    }

    if (Date.now() <= this.wakeWordExpiresAt) {
      this.wakeWordExpiresAt = 0;
      this.voiceCommandContinuationExpiresAt = Date.now() + VOICE_COMMAND_CONTINUATION_TIMEOUT;
      this.handleVoiceCommand(transcript, transcript);
      return;
    }

    if (Date.now() <= this.voiceCommandContinuationExpiresAt) {
      this.voiceCommandContinuationExpiresAt = Date.now() + VOICE_COMMAND_CONTINUATION_TIMEOUT;
      this.handleVoiceCommand(transcript, transcript);
      return;
    }

    // Keep listening for the wake word without displaying or retaining speech before activation.
    this.lastVoiceCommand = '';
  }

  private getWakeWordMatch(transcript: string): RegExpMatchArray | null {
    return this.normalizeVoiceText(transcript)
      .match(/\b(?:hey\s+)?(?:mirror|mirrors|mirros|mira|miroir|mirroir|miror|myr|mir)\b(?:\s+(.*))?/);
  }

  private hasWakeWord(transcript: string): boolean {
    return this.getWakeWordMatch(transcript) !== null;
  }

  private noteWakeWordDetected(): void {
    if (Date.now() <= this.wakeWordExpiresAt || Date.now() <= this.voiceCommandContinuationExpiresAt) return;
    this.lastVoiceCommand = '';
    this.wakeWordExpiresAt = Date.now() + WAKE_WORD_TIMEOUT;
    this.voiceCommandContinuationExpiresAt = 0;
    this.voiceStatus = 'Wake word heard. Say your command now.';
  }

  private handleVoiceCommand(transcript: string, heardTranscript = transcript): void {
    this.lastVoiceCommand = heardTranscript;
    if (this.lastVoiceCommandTimer !== null) window.clearTimeout(this.lastVoiceCommandTimer);
    this.lastVoiceCommandTimer = window.setTimeout(() => {
      this.lastVoiceCommand = '';
      this.lastVoiceCommandTimer = null;
    }, VOICE_COMMAND_CONTINUATION_TIMEOUT);
    const command = this.toEnglishVoiceCommand(this.normalizeVoiceText(transcript));

    if (/^(?:open|show|display)\s+(?:the\s+)?(?:information(?:\s+panel)?|info|details|sidebar|side panel)$/.test(command)) {
      this.informationPanelOpen = true;
      this.voiceStatus = 'Information panel opened.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:close|hide|dismiss)\s+(?:the\s+)?(?:information(?:\s+panel)?|info|details|sidebar|side panel)$/.test(command)) {
      this.informationPanelOpen = false;
      this.voiceStatus = 'Information panel closed.';
      this.speak(this.voiceStatus);
      return;
    }

    const informationPositionCommand = command.match(/^(?:(?:move|put|place|position|display|show|set|open)\s+)?(?:the\s+)?(?:information(?:\s+panel)?|info|details|sidebar|side panel)\s+(?:to|on|at|in|toward|towards)\s+(?:the\s+)?(left|right|top|bottom)$/);
    const informationPosition = informationPositionCommand
      ? this.informationPositionFor(informationPositionCommand[1])
      : null;
    if (informationPosition) {
      this.informationPosition = informationPosition;
      this.informationPanelOpen = true;
      this.voiceStatus = `Information panel moved to the ${informationPosition}.`;
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:zoom\s+out|zoom\s+back\s+out|reset\s+zoom|return\s+to\s+(?:the\s+)?normal(?:\s+view)?|normal\s+view)$/.test(command)) {
      this.cameraZoomTarget = null;
      this.voiceStatus = 'Back to the normal view.';
      this.speak(this.voiceStatus);
      return;
    }

    const zoomCommand = command.match(/^(?:please\s+)?zoom\s+(?:in\s+)?(?:on|onto|into|at)\s+(.+?)(?:\s+please)?$/);
    if (zoomCommand) {
      const target = this.cameraZoomTargetFor(zoomCommand[1]);
      if (target) {
        this.cameraZoomTarget = target;
        this.voiceStatus = `Zooming in on ${this.cameraZoomLabel.toLowerCase()}. Say “zoom out” to return to the normal view.`;
      } else {
        this.voiceStatus = 'I can zoom in on your face, upper body, waist, arms, legs, shoes, or full body.';
      }
      this.speak(this.voiceStatus);
      return;
    }

    if (this.pendingArchiveSave) {
      this.handleArchiveSaveDestination(command);
      return;
    }

    if (this.archiveCategoryBrowseKind && /^(?:never\s+mind|nevermind|cancel|dismiss|remove\s+suggestions|clear\s+suggestions)$/.test(command)) {
      this.cancelCategoryBrowse();
      return;
    }

    if (this.archiveCategoryBrowseKind && this.isYes(command)) {
      this.commitCategorySuggestion();
      return;
    }

    if (this.pendingVoiceQuestion && this.isYes(command)) {
      this.answerVoiceQuestion(true);
      return;
    }
    if (this.pendingVoiceQuestion && this.isNo(command)) {
      this.answerVoiceQuestion(false);
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;

    if (/^(?:remove|close|hide|dismiss|clear)\s+(?:the\s+)?recommendations?$/.test(command)) {
      this.closeRecommendations();
      this.voiceStatus = 'Recommendations closed. Your current look is unchanged.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:please\s+)?(?:open|show|display)\s+(?:(?:my|the)\s+)?(?:archive|pieces|items)$/.test(command)) {
      this.informationPanelOpen = true;
      this.archivePanelOpen = true;
      this.closeRecommendations();
      this.openArchiveView('items');
      this.refreshArchiveItems();
      return;
    }

    if (/^(?:(?:please|hey)\s+)?(?:open|show|display|ouvre|ouvrir|montre|montrez|affiche|affichez)\s+(?:(?:my|the|mes|les|my)\s+)?(?:outfits?|tenues?|looks?)$/.test(command)
      || /^(?:my|mes|les)\s+(?:outfits?|tenues?|looks?)$/.test(command)) {
      this.informationPanelOpen = true;
      this.archivePanelOpen = true;
      this.closeRecommendations();
      this.openArchiveView('outfits');
      this.refreshArchiveItems();
      return;
    }

    if (/^(?:open|show|display)\s+(?:my\s+)?(?:the\s+)?boards$/.test(command)
      || /^(?:browse|view|go)\s+(?:through\s+)?(?:my\s+)?(?:the\s+)?boards$/.test(command)) {
      this.informationPanelOpen = true;
      this.archivePanelOpen = true;
      this.openArchiveView('boards');
      this.closeRecommendations();
      this.refreshArchiveItems();
      this.voiceStatus = !this.archiveItemsLoaded
        ? 'Loading your archive boards…'
        : this.archiveBoards.length
        ? `Your boards are open. Say “open ${this.archiveBoards[0].name} board” or choose one from the list.`
        : 'Your boards are open. Boards you create in My archive on your phone will appear here.';
      this.speak(this.voiceStatus);
      return;
    }

    const boardCommand = command.match(/^(?:open|show|display|browse|view)\s+(?:(?:my|the)\s+)?(.+?)\s+board(?:\s+please)?$/)
      || command.match(/^(?:open|show|display|browse|view)\s+(?:my\s+)?(?:the\s+)?board\s+(?:(?:called|named)\s+)?(.+?)(?:\s+please)?$/);
    if (boardCommand) {
      this.informationPanelOpen = true;
      this.archivePanelOpen = true;
      this.closeRecommendations();
      this.openArchiveView('boards');
      this.openArchiveBoardByName(boardCommand[1]);
      return;
    }

    const categoryBrowse = this.archiveCategoryRequest(command);
    if (categoryBrowse) {
      this.beginCategoryBrowse(categoryBrowse.kind, categoryBrowse.label);
      return;
    }

    if (/^(?:close|hide|dismiss)\s+(?:my\s+)?(?:the\s+)?archive$/.test(command)) {
      this.endCategoryBrowse();
      this.clearUnconfirmedArchivePreview();
      this.archivePanelOpen = false;
      this.pendingArchiveViewPreview = null;
      this.voiceStatus = 'My archive closed.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/\b(?:start|turn on|enable|activate)\b.*\b(?:camera|webcam|mirror)\b/.test(command)
      || /\b(?:camera|webcam)\s+(?:on|start)\b/.test(command)) {
      this.voiceStatus = 'Starting the camera. Your browser will ask you to allow camera access.';
      this.speak(this.voiceStatus);
      void this.startCamera();
      return;
    }

    if (/\b(?:stop|turn off|disable)\b.*\b(?:camera|webcam|mirror)\b/.test(command)
      || /\b(?:camera|webcam)\s+(?:off|stop)\b/.test(command)) {
      this.stopCamera();
      this.voiceStatus = 'Camera stopped.';
      this.speak(this.voiceStatus);
      return;
    }

    if (/^(?:please\s+)?(?:save|keep)\s+(?:(?:this|the|my|current)\s+)?(?:look|outfit)(?:\s+(?:in|to)\s+(?:my\s+)?(?:archive|outfits?))?$/.test(command)) {
      this.beginCurrentOutfitSave();
      return;
    }

    const saveItemMatch = command.match(/^(?:please\s+)?save\s+(.+)$/);
    if (saveItemMatch) {
      const query = saveItemMatch[1]
        .replace(/\s+(?:in|to)\s+(?:my\s+)?archive$/, '')
        .replace(/^(?:the|a|an)\s+/, '')
        .trim();
      this.beginArchiveItemSave(query);
      return;
    }

    if (this.handleVoiceItemCommand(command)) {
      return;
    }

    const query = this.extractArchiveQuery(command);
    if (query) {
      this.searchArchive(query);
      return;
    }

    if (this.isYes(command) || this.isNo(command)) {
      this.voiceStatus = 'There is no question waiting for a yes or no answer.';
      this.speak(this.voiceStatus);
      return;
    }

    this.voiceStatus = `I heard “${transcript}”, but I do not recognize that command. Try “turn on camera” or “suggest green T-shirts”.`;
    this.speak(this.voiceStatus);
  }

  private beginCurrentOutfitSave(): void {
    const items = this.overlayItems.filter(item => String(item.id).trim());
    const itemIds = [...new Set(items.map(item => String(item.id)))];
    if (!itemIds.length) {
      this.voiceStatus = 'There is no outfit on the mirror to save.';
      this.speak(this.voiceStatus);
      return;
    }

    this.beginArchiveSave({
      kind: 'outfit',
      itemIds,
      name: items.map(item => item.name).join(' + ').slice(0, 100)
    });
  }

  private beginArchiveItemSave(query: string): void {
    if (!this.archiveItemsLoaded) {
      this.pendingArchiveSaveItemQuery = query;
      this.voiceStatus = 'Loading your archive so I can find that piece…';
      this.speak(this.voiceStatus);
      this.refreshArchiveItems();
      return;
    }

    const terms = this.getSearchTerms(query);
    const matches = terms.length
      ? this.archiveItems.filter(item => this.matchesArchiveItem(item, terms))
      : [];
    if (!matches.length) {
      this.voiceStatus = `I could not find “${query}” in your archive or recommendations.`;
      this.speak(this.voiceStatus);
      return;
    }
    if (matches.length > 1) {
      this.voiceStatus = `I found several matching pieces: ${matches.map(item => item.name).join(', ')}. Please say the full item name.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.beginArchiveSave({ kind: 'item', item: matches[0] });
  }

  private beginArchiveSave(save: PendingArchiveSave): void {
    this.pendingArchiveSave = save;
    this.pendingArchiveSavePrompted = false;
    this.pendingArchiveSaveDestinationCommand = null;
    this.pendingVoiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.errorMessage = '';
    if (!this.archiveItemsLoaded) {
      this.voiceStatus = 'Loading your archive and boards…';
      this.speak(this.voiceStatus);
      this.refreshArchiveItems();
      return;
    }
    this.askArchiveSaveDestination();
  }

  private askArchiveSaveDestination(): void {
    const save = this.pendingArchiveSave;
    if (!save) return;

    const boards = this.archiveBoards.map(board => `“${board.name} board”`);
    const defaults = save.kind === 'item' ? 'My archive' : 'My Outfits';
    const destinations = [defaults, ...boards].join(', ');
    this.voiceQuestion = `Where should I save ${save.kind === 'item' ? save.item.name : 'this outfit'}? Say ${destinations}.`;
    this.pendingArchiveSavePrompted = true;
    this.continueListeningForVoiceResponse();
    this.voiceStatus = this.voiceQuestion;
    this.speak(this.voiceQuestion);
  }

  private handleArchiveSaveDestination(command: string): void {
    const save = this.pendingArchiveSave;
    if (!save) return;
    this.pendingVoiceResponseExpiresAt = 0;

    if (/^(?:cancel|never mind|nevermind|forget it|don't save|do not save)$/.test(command)) {
      this.pendingArchiveSave = null;
      this.pendingArchiveSavePrompted = false;
      this.pendingVoiceResponseExpiresAt = 0;
      this.voiceQuestion = null;
      this.voiceStatus = 'Okay, I will not save it.';
      this.speak(this.voiceStatus);
      return;
    }

    if (!this.archiveItemsLoaded) {
      this.pendingArchiveSaveDestinationCommand = command;
      this.continueListeningForVoiceResponse();
      this.voiceStatus = 'Still loading your archive. I will use that destination when it is ready.';
      this.speak(this.voiceStatus);
      this.refreshArchiveItems();
      return;
    }

    const destinationText = command
      .replace(/^(?:just\s+)?(?:save|keep|put|add|place|choose|select|use)\s+(?:it\s+)?/, '')
      .replace(/^(?:in|to)\s+/, '')
      .replace(/^(?:my|the)\s+/, '')
      .replace(/^board\s+(?:called\s+)?/, '')
      .replace(/\s+board$/, '')
      .replace(/\s+please$/, '')
      .trim();
    const normalized = this.normalizeArchiveText(destinationText);
    const defaultDestination = /^(?:archive|pieces|saved pieces)$/.test(normalized)
      || /^(?:just\s+)?(?:save|keep)\s+it$/.test(command)
      ? (save.kind === 'item' ? 'archive' : 'outfits')
      : /^(?:outfits?|my outfits?)$/.test(normalized) && save.kind === 'outfit'
        ? 'outfits'
        : null;

    if (defaultDestination) {
      this.commitArchiveSave(save, { type: defaultDestination });
      return;
    }

    if (/^(?:outfits?|my outfits?)$/.test(normalized) && save.kind === 'item') {
      this.continueListeningForVoiceResponse();
      this.voiceStatus = 'Pieces can be saved to My archive or to one of your boards.';
      this.speak(this.voiceStatus);
      return;
    }

    const exactMatches = this.archiveBoards.filter(board =>
      this.normalizeArchiveText(board.name) === normalized
    );
    const matches = exactMatches.length
      ? exactMatches
      : this.archiveBoards.filter(board => {
        const name = this.normalizeArchiveText(board.name);
        return normalized && (name.includes(normalized) || normalized.includes(name));
      });

    if (matches.length === 1) {
      this.commitArchiveSave(save, { type: 'board', board: matches[0] });
      return;
    }
    if (matches.length > 1) {
      this.continueListeningForVoiceResponse();
      this.voiceStatus = `More than one board matches. Please say the full name: ${matches.map(board => board.name).join(', ')}.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.voiceStatus = this.archiveBoards.length
      ? `I could not find that destination. Say ${save.kind === 'item' ? 'My archive' : 'My Outfits'} or name a board: ${this.archiveBoards.map(board => board.name).join(', ')}.`
      : `I could not find that destination. Say ${save.kind === 'item' ? 'My archive' : 'My Outfits'}.`;
    this.continueListeningForVoiceResponse();
    this.speak(this.voiceStatus);
  }

  private commitArchiveSave(save: PendingArchiveSave, destination: ArchiveSaveDestination): void {
    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    const stateUrl = `${environment.host}/api/archive/state/${encodeURIComponent(userId)}`;

    if (save.kind === 'item') {
      if (destination.type === 'board') {
        this.saveArchiveBoardItem(save, destination.board, 'garment', String(save.item.id), stateUrl, userId);
        return;
      }

      this.http.post<any>(
        `${stateUrl}/saved/${encodeURIComponent(String(save.item.id))}`,
        { active: true }
      ).subscribe({
        next: state => this.zone.run(() => {
          this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
          this.archiveItemIds = new Set([
            ...(state?.likedIds || []),
            ...(state?.savedItemIds || []),
            ...(state?.wardrobeItemIds || [])
          ].map((id: unknown) => String(id)));
          this.archiveItems = this.archiveItems.map(item => ({
            ...item,
            saved: this.archiveItemIds.has(String(item.id))
          }));
          this.sockets.publish('archive:state:update', { userId, state });
          this.finishArchiveSave(`${save.item.name} saved to My archive.`);
        }),
        error: error => this.zone.run(() => this.failArchiveSave(
          `Could not save ${save.item.name} to My archive: ${this.describeArchiveSaveError(error)}`
        ))
      });
      return;
    }

    this.http.post<any>(`${stateUrl}/looks`, { itemIds: save.itemIds }).subscribe({
      next: response => this.zone.run(() => {
        const outfit = response?.savedOutfit as ArchiveOutfit | undefined;
        if (!outfit?.id) {
          this.failArchiveSave('The server did not return the saved outfit. Please try again.');
          return;
        }
        this.archiveOutfits = Array.isArray(response?.outfits)
          ? response.outfits
          : [outfit, ...this.archiveOutfits.filter(existing => existing.id !== outfit.id)];
        this.savedLookKeys = new Set((response?.savedLooks || []).map((look: any) => look.key));
        this.sockets.publish('archive:state', response);

        if (destination.type === 'board') {
          this.saveArchiveBoardItem(save, destination.board, 'outfit', outfit.id, stateUrl, userId);
          return;
        }
        this.finishArchiveSave(`${outfit.name} saved to My Outfits.`);
      }),
      error: error => this.zone.run(() => this.failArchiveSave(
        `Could not save this outfit to My Outfits: ${this.describeArchiveSaveError(error)}`
      ))
    });
  }

  private saveArchiveBoardItem(
    save: PendingArchiveSave,
    board: ArchiveBoard,
    entityType: ArchiveBoardItem['entityType'],
    entityId: string,
    stateUrl: string,
    userId: string
  ): void {
    const items = board.items?.length
      ? board.items.map(item => ({ ...item }))
      : (board.itemIds || []).map((id, position): ArchiveBoardItem => ({
        entityType: this.archiveOutfits.some(outfit => outfit.id === id)
          ? 'outfit'
          : this.archiveItems.some(item => String(item.id) === id) ? 'garment' : 'look',
        entityId: id,
        position
      }));
    if (items.some(item => item.entityType === entityType && item.entityId === entityId)) {
      this.finishArchiveSave(save.kind === 'item'
        ? `${save.item.name} is already in the ${board.name} board.`
        : `This outfit is already in the ${board.name} board.`);
      return;
    }

    const updatedBoard: ArchiveBoard = {
      ...board,
      items: [...items, { entityType, entityId, position: items.length }],
      itemIds: [...new Set([...items.map(item => item.entityId), entityId])]
    };
    const updatedBoards = this.archiveBoards.map(current =>
      current.id === board.id ? updatedBoard : current
    );

    this.http.put<any>(stateUrl, { boards: updatedBoards }).subscribe({
      next: state => this.zone.run(() => {
        this.archiveBoards = Array.isArray(state?.boards) ? state.boards : updatedBoards;
        this.sockets.publish('archive:state:update', { userId, state });
        this.finishArchiveSave(save.kind === 'item'
          ? `${save.item.name} saved to the ${board.name} board.`
          : `Outfit saved to the ${board.name} board and My Outfits.`);
      }),
      error: error => this.zone.run(() => this.failArchiveSave(save.kind === 'outfit'
        ? `The outfit is saved to My Outfits, but could not be added to the ${board.name} board: ${this.describeArchiveSaveError(error)}`
        : `Could not save ${save.item.name} to the ${board.name} board: ${this.describeArchiveSaveError(error)}`
      ))
    });
  }

  private finishArchiveSave(message: string): void {
    this.pendingArchiveSave = null;
    this.pendingArchiveSavePrompted = false;
    this.pendingArchiveSaveDestinationCommand = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.voiceQuestion = null;
    this.statusMessage = message;
    this.voiceStatus = message;
    this.speak(message);
  }

  private failArchiveSave(message: string): void {
    this.errorMessage = message;
    this.statusMessage = message;
    this.voiceStatus = message;
    if (this.pendingArchiveSave) this.continueListeningForVoiceResponse();
    this.speak(message);
  }

  private continueListeningForVoiceResponse(): void {
    this.pendingVoiceResponseExpiresAt = Date.now() + VOICE_FOLLOW_UP_TIMEOUT;
  }

  private describeArchiveSaveError(error: unknown): string {
    if (error && typeof error === 'object' && 'error' in error) {
      const details = error.error;
      if (details && typeof details === 'object' && 'message' in details && typeof details.message === 'string') {
        return details.message;
      }
    }
    return this.describeError(error);
  }

  private handleVoiceItemCommand(command: string): boolean {
    const match = command.match(/^(?:please\s+)?(add|include|put on|try on|remove|take off|delete)\s+(.+)$/);
    if (!match) {
      return false;
    }

    const action = /^(?:remove|take off|delete)$/.test(match[1]) ? 'remove' : 'add';
    const query = match[2]
      .replace(/\s+(?:to|from)\s+(?:(?:my|the)\s+)?(?:look|outfit)$/, '')
      .trim();

    if (!this.archiveItemsLoaded) {
      this.pendingArchiveVoiceCommand = command;
      this.voiceStatus = 'Loading My archive and recommendations…';
      this.refreshArchiveItems();
      return true;
    }

    const terms = this.getSearchTerms(query);
    const matches = terms.length === 0
      ? []
      : this.archiveItems.filter(item =>
        this.matchesArchiveItem(item, terms)
      );

    if (matches.length === 0) {
      this.voiceStatus = `I could not find “${query}” in My archive or the recommendations.`;
      this.speak(this.voiceStatus);
      return true;
    }

    if (matches.length > 1) {
      const itemNames = matches.map(item => item.name).join(', ');
      this.voiceStatus = `I found several matching items: ${itemNames}. Please say the full item name.`;
      this.speak(this.voiceStatus);
      return true;
    }

    const item = matches[0];
    const itemId = String(item.id);
    if (action === 'add') {
      const recommendationIndex = this.recommendedArchiveItems.findIndex(
        recommendation => String(recommendation.id) === itemId
      );
      if (this.recommendationPanelOpen && recommendationIndex >= 0) {
        this.previewRecommendation(item, recommendationIndex);
        return true;
      }

      this.confirmedArchiveItemIds.add(itemId);
      if (this.isArchiveItemSelected(item)) {
        this.voiceStatus = `${item.name} is already in your look.`;
      } else {
        this.selectItem(item);
        this.statusMessage = this.cameraActive
          ? `Trying on ${item.name}.`
          : `Added ${item.name}. Enable the camera or say “turn on camera” to try it on.`;
        this.voiceStatus = `Added ${item.name} to your look.`;
      }
    } else if (this.isArchiveItemSelected(item)) {
      this.confirmedArchiveItemIds.delete(itemId);
      this.removeItemFromLook(itemId);
      this.statusMessage = `Removed ${item.name} from your look.`;
      this.voiceStatus = `Removed ${item.name} from your look.`;
    } else {
      this.voiceStatus = `${item.name} is not in your current look.`;
    }

    this.speak(this.voiceStatus);
    return true;
  }

  private answerVoiceQuestion(yes: boolean): void {
    const question = this.pendingVoiceQuestion;
    if (!question) {
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    (yes ? question.onYes : question.onNo)();
  }

  private askVoiceQuestion(prompt: string, onYes: () => void, onNo: () => void): void {
    this.pendingVoiceQuestion = { prompt, onYes, onNo };
    this.voiceQuestion = prompt;
    this.continueListeningForVoiceResponse();
    this.voiceStatus = 'Waiting for your answer. Say “keep it on” to confirm, or “no” to decline.';
    this.speak(prompt);
  }

  private searchArchive(query: string): void {
    this.endCategoryBrowse();
    if (!this.archiveItemsLoaded) {
      this.pendingRecommendationQuery = query;
      this.voiceStatus = 'Loading matching archive items…';
      this.refreshArchiveItems();
      return;
    }

    const terms = this.getSearchTerms(query);
    if (terms.length === 0) {
      this.voiceStatus = 'Tell me a colour or item type to search for.';
      this.speak(this.voiceStatus);
      return;
    }

    this.suggestionItems = this.archiveItems
      .filter(item => this.matchesArchiveItem(item, terms))
      .slice(0, 4);

    if (this.suggestionItems.length === 0) {
      this.closeRecommendations();
      this.voiceStatus = `I could not find archive items matching “${query}”. Try another colour or item type.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.informationPanelOpen = true;
    this.clearUnconfirmedArchivePreview();
    this.archivePanelOpen = false;
    this.recommendationPanelOpen = true;
    this.recommendationPreviewItem = null;
    this.recommendationIndex = -1;
    this.voiceStatus = `I found ${this.suggestionItems.length} recommendations for “${query}”.`;
    this.previewRecommendation(this.recommendedArchiveItems[0], 0);
  }

  private closeRecommendations(): void {
    this.recommendationPanelOpen = false;
    this.recommendationPreviewItem = null;
    this.suggestionItems = [];
    this.recommendationIndex = -1;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
  }

  private resolveArchiveBoardItem(boardItem: ArchiveBoardItem): ArchiveSwipeEntry | null {
    if (boardItem.entityType === 'outfit') {
      const outfit = this.archiveOutfits.find(item => item.id === boardItem.entityId);
      if (!outfit) return null;
      const items = this.archiveItemsForIds(outfit.garmentIds);
      return {
        id: `outfit:${outfit.id}`,
        name: outfit.name,
        type: 'outfit',
        image: this.archiveImage(outfit.coverImage) || items[0]?.image || '',
        detail: `${items.length} ${items.length === 1 ? 'piece' : 'pieces'} · OUTFIT`,
        items
      };
    }

    if (boardItem.entityType === 'look') {
      const look = this.archiveLooks.find(item => item.id === boardItem.entityId);
      if (!look) return null;
      const items = this.archiveItemsForIds(look.itemIds || []);
      return {
        id: `look:${look.id}`,
        name: look.name,
        type: 'look',
        image: this.archiveImage(look.image),
        detail: `${look.designer || 'THE ARCHIVE'} · LOOK`,
        items
      };
    }

    const garment = this.archiveItems.find(item => String(item.id) === boardItem.entityId);
    return garment ? {
      id: `garment:${garment.id}`,
      name: garment.name,
      type: 'garment',
      image: garment.image,
      detail: `${garment.designer || 'THE ARCHIVE'} · ${garment.category}`,
      items: [garment]
    } : null;
  }

  private archiveItemsForIds(ids: string[]): WardrobeItem[] {
    return [...new Set(ids)]
      .map(id => this.archiveItems.find(item => String(item.id) === String(id)))
      .filter((item): item is WardrobeItem => Boolean(item));
  }

  archiveImage(image?: string): string {
    if (!image) return '';
    return image.startsWith('/') ? `${environment.host}${image}` : image;
  }

  private openArchiveBoardByName(name: string): void {
    if (!this.archiveItemsLoaded) {
      this.pendingArchiveBoardCommand = name;
      this.voiceStatus = 'Loading your archive boards…';
      this.refreshArchiveItems();
      return;
    }

    const query = this.normalizeArchiveText(name);
    const exactMatches = this.archiveBoards.filter(board =>
      this.normalizeArchiveText(board.name) === query
    );
    const matches = exactMatches.length
      ? exactMatches
      : this.archiveBoards.filter(board => {
        const boardName = this.normalizeArchiveText(board.name);
        return boardName.includes(query) || query.includes(boardName);
      });

    if (matches.length === 0) {
      const available = this.archiveBoards.map(board => board.name);
      this.voiceStatus = available.length
        ? `I could not find the ${name} board. Available boards: ${available.join(', ')}.`
        : 'You do not have any boards yet. Create one in My archive on your phone.';
      this.speak(this.voiceStatus);
      return;
    }
    if (matches.length > 1) {
      this.voiceStatus = `I found several matching boards: ${matches.map(board => board.name).join(', ')}. Please say the full board name.`;
      this.speak(this.voiceStatus);
      return;
    }

    this.openArchiveBoard(matches[0]);
  }

  private beginCategoryBrowse(kind: OverlayKind, label: string): void {
    this.endCategoryBrowse();
    this.clearUnconfirmedArchivePreview();
    this.closeRecommendations();
    this.informationPanelOpen = true;
    this.archivePanelOpen = true;
    this.categorySuggestionIndex = 0;
    this.archiveCategoryBrowseKind = kind;
    this.archiveCategoryBrowseLabel = label;
    const currentItem = this.selectedItems.find(item => this.overlayKindForItem(item) === kind);
    this.archiveCategoryOriginalItemId = currentItem ? String(currentItem.id) : null;
    this.archiveCategoryBaseSelectedItems = [...this.selectedItems];
    this.archiveCategoryBaseConfirmedIds = new Set(this.confirmedArchiveItemIds);

    if (!this.archiveItemsLoaded) {
      this.pendingCategoryBrowsePreview = true;
      this.voiceStatus = `Loading your ${label} from My Pieces…`;
      this.refreshArchiveItems();
      return;
    }
    this.previewInitialCategoryCandidate();
  }

  private previewInitialCategoryCandidate(): void {
    const entries = this.categorySuggestionEntries;
    if (!entries.length) {
      this.voiceStatus = `There are no other ${this.archiveCategoryBrowseLabel} in My Pieces.`;
      this.speak(this.voiceStatus);
      return;
    }
    this.previewCategoryEntryAt(0);
  }

  private archiveCategoryRequest(command: string): { kind: OverlayKind; label: string } | null {
    const match = command.match(/^(?:(?:let me|i want to|can i)\s+)?(?:browse|look|shop|try|see|show|find)\s+(?:(?:through|for|among)\s+)?(?:(?:the|other|different|some|available|my)\s+)*(t\s*shirts?|tshirts?|pants?|trousers?|jeans|shorts|skirts?|bottoms|shirts?|tops?|blouses?|sweaters?|knits?|jackets?|coats?|outerwear|dresses?|gowns?|shoes|boots?|sneakers?|bags?|glasses|frames|accessories)(?:\s+(?:from|in)\s+my\s+pieces)?(?:\s+for\s+(?:this|the)\s+outfit)?$/);
    const category = match?.[1];
    if (!category) return null;
    if (/^(pants?|trousers?|jeans|shorts|skirts?|bottoms)$/.test(category)) return { kind: 'bottom', label: 'pants' };
    if (/^(t\s*shirts?|tshirts?|shirts?|tops?|blouses?|sweaters?|knits?)$/.test(category)) return { kind: 'top', label: 'shirts' };
    if (/^(jackets?|coats?|outerwear)$/.test(category)) return { kind: 'outerwear', label: 'jackets' };
    if (/^(dresses?|gowns?)$/.test(category)) return { kind: 'dress', label: 'dresses' };
    if (/^(shoes|boots?|sneakers?)$/.test(category)) return { kind: 'shoes', label: 'shoes' };
    if (/^bags?$/.test(category)) return { kind: 'bag', label: 'bags' };
    if (/^(glasses|frames)$/.test(category)) return { kind: 'glasses', label: 'glasses' };
    if (/^accessories$/.test(category)) return { kind: 'accessory', label: 'accessories' };
    return null;
  }

  chooseCategorySuggestion(index: number): void {
    this.previewCategoryEntryAt(index);
  }

  cancelCategoryBrowse(): void {
    this.endCategoryBrowse();
    this.voiceStatus = 'Category suggestions dismissed. Your saved outfit is unchanged.';
    this.speak(this.voiceStatus);
  }

  previewRecommendation(item: WardrobeItem, index: number): void {
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.recommendationIndex = index;
    this.recommendationPreviewItem = this.toMirrorItem(item);
    this.setGestureFeedback(`Previewing ${item.name}`);
    this.askVoiceQuestion(
      `Would you like to keep ${item.name} in your look? Say “keep it on” to replace the current item in that area, or “no” to restore it.`,
      () => this.keepRecommendation(item),
      () => {
        this.recommendationPreviewItem = null;
        this.voiceStatus = `Skipped ${item.name}. Your previous item has been restored.`;
        this.speak(this.voiceStatus);
      }
    );
  }

  private keepRecommendation(item: WardrobeItem): void {
    const mirrorItem = this.toMirrorItem(item);
    const replacedIds = new Set(this.selectedItems
      .filter(selected => this.previewReplacesSelectedItem(selected, mirrorItem))
      .map(selected => String(selected.id)));
    this.selectedItems = this.selectedItems.filter(
      selected => !replacedIds.has(String(selected.id))
    );
    replacedIds.forEach(id => this.confirmedArchiveItemIds.delete(id));
    this.confirmedArchiveItemIds.add(String(item.id));
    this.recommendationPreviewItem = null;
    this.selectItem(item);
    this.statusMessage = `Trying on ${item.name}.`;
    this.voiceStatus = `${item.name} is now in your look. Say “remove ${item.name}” to take it off.`;
    this.speak(this.voiceStatus);
  }

  private detectRecommendationSwipe(pose: NormalizedLandmark[], now: number): void {
    this.detectRaisedHandGesture(pose, now);
    const swipeItems = this.archiveCategoryBrowseKind
      ? this.categorySuggestionEntries.filter(entry => entry.items.length > 0)
      : this.archivePanelOpen
      ? this.archiveSwipeEntries.filter(entry => entry.items.length > 0)
      : this.recommendationPanelOpen ? this.recommendedArchiveItems : [];
    if (swipeItems.length === 0) {
      this.swipeGestureTracks.clear();
      this.gestureHandDetected = false;
      return;
    }
    if (now - this.lastRecommendationSwipeAt < SWIPE_COOLDOWN) {
      return;
    }

    this.gestureHandDetected = false;
    for (const wristIndex of [15, 16] as const) {
      const wrist = pose[wristIndex];
      if (
        !wrist
        || (wrist.visibility ?? 0) < 0.4
        || wrist.x < 0
        || wrist.x > 1
      ) {
        this.swipeGestureTracks.delete(wristIndex);
        continue;
      }

      this.gestureHandDetected = true;
      const x = 1 - wrist.x;
      const y = wrist.y;
      const track = this.swipeGestureTracks.get(wristIndex);
      if (
        !track
        || now - track.startedAt > SWIPE_MAX_DURATION
        || Math.abs(y - track.startY) > 0.24
        || x < track.lastX - 0.08
      ) {
        this.swipeGestureTracks.set(wristIndex, { startX: x, startY: y, lastX: x, startedAt: now });
        continue;
      }

      track.lastX = x;
      if (x - track.startX >= SWIPE_DISTANCE) {
        this.lastRecommendationSwipeAt = now;
        this.swipeGestureTracks.clear();
        if (this.archivePanelOpen) {
          this.advanceArchiveItem();
        } else {
          this.advanceRecommendation();
        }
        return;
      }
    }
  }

  private detectRaisedHandGesture(pose: NormalizedLandmark[], now: number): void {
    const raised = ([15, 16] as const).some((wristIndex, index) => {
      const shoulder = pose[index === 0 ? 11 : 12];
      const wrist = pose[wristIndex];
      return !!shoulder && !!wrist
        && (shoulder.visibility ?? 0) > 0.4
        && (wrist.visibility ?? 0) > 0.4
        && wrist.y < shoulder.y - 0.08;
    });

    if (!raised) {
      this.raisedHandStartedAt = null;
      this.raisedHandTriggered = false;
      this.raisedHandProgress = 0;
      return;
    }
    if (this.raisedHandTriggered) return;
    this.raisedHandStartedAt ??= now;
    this.raisedHandProgress = Math.min(1, (now - this.raisedHandStartedAt) / MENU_GESTURE_HOLD);
    if (this.raisedHandProgress >= 1) {
      this.raisedHandTriggered = true;
      this.raisedHandProgress = 0;
      this.informationPanelOpen = !this.informationPanelOpen;
      this.setGestureFeedback(this.informationPanelOpen ? 'Menu ouvert' : 'Menu fermé');
    }
  }

  private advanceArchiveItem(): void {
    if (this.archiveCategoryBrowseKind) {
      this.advanceCategoryBrowse();
      return;
    }

    const entries = this.archiveSwipeEntries;
    if (!entries.some(entry => entry.items.length > 0)) {
      return;
    }

    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    const selectedIndex = entries.findIndex(entry =>
      entry.items.some(item =>
        this.isArchiveItemSelected(item) && !this.confirmedArchiveItemIds.has(String(item.id))
      )
    );
    const currentIndex = this.archiveSwipeIndex >= 0 && this.archiveSwipeIndex < entries.length
      ? this.archiveSwipeIndex
      : selectedIndex;
    let nextIndex = -1;
    for (let offset = 1; offset <= entries.length; offset += 1) {
      const candidateIndex = currentIndex < 0 ? offset - 1 : (currentIndex + offset) % entries.length;
      if (candidateIndex !== currentIndex
        && entries[candidateIndex].items.length > 0
        && entries[candidateIndex].items.some(item => !this.confirmedArchiveItemIds.has(String(item.id)))) {
        nextIndex = candidateIndex;
        break;
      }
    }
    if (nextIndex < 0) {
      this.gestureFeedback = entries.length === 1
        ? 'This is the only available archive entry.'
        : 'All archive items are kept in your look. Say “remove” to take one off.';
      this.voiceStatus = this.gestureFeedback;
      this.speak(this.voiceStatus);
      return;
    }

    this.previewArchiveEntryAt(nextIndex);
  }

  private advanceCategoryBrowse(): void {
    const entries = this.categorySuggestionEntries;
    if (entries.length <= 1) {
      this.gestureFeedback = `No other ${this.archiveCategoryBrowseLabel} are available in My Pieces.`;
      this.voiceStatus = this.gestureFeedback;
      return;
    }
    const nextIndex = (this.categorySuggestionIndex + 1) % entries.length;
    this.previewCategoryEntryAt(nextIndex);
  }

  private previewCategoryEntryAt(index: number): void {
    const entry = this.categorySuggestionEntries[index];
    const item = entry?.items[0];
    const kind = this.archiveCategoryBrowseKind;
    if (!entry || !item || !kind) return;

    this.categorySuggestionIndex = index;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.recommendationPreviewItem = null;

    const candidate = this.toMirrorItem(item);
    const candidateId = String(candidate.id);
    const candidateAlreadyCommitted = this.archiveCategoryBaseSelectedItems.some(
      selected => String(selected.id) === candidateId
    ) && this.archiveCategoryBaseConfirmedIds.has(candidateId);
    this.selectedItems = this.selectedItems.filter(selected => {
      if (this.overlayKindForItem(selected) !== kind) return true;
      if (String(selected.id) !== candidateId) this.confirmedArchiveItemIds.delete(String(selected.id));
      return false;
    });
    if (!candidateAlreadyCommitted) this.confirmedArchiveItemIds.delete(candidateId);
    this.selectedItems = [...this.selectedItems, candidate];
    if (candidateAlreadyCommitted) this.confirmedArchiveItemIds.add(candidateId);
    this.setCurrentItem(candidate);
    this.publishMirrorState();
    this.setGestureFeedback(`Previewing ${item.name}`);

    if (candidateAlreadyCommitted) {
      this.voiceStatus = `${item.name} is already kept in this outfit.`;
      return;
    }

    this.askVoiceQuestion(
      `Replace the ${this.archiveCategoryBrowseLabel} with ${item.name}? Say “change the ${this.archiveCategoryBrowseLabel}” or “keep this ${item.name} for this outfit”. Say “no” to restore the previous outfit.`,
      () => this.commitCategorySuggestion(candidateId),
      () => {
        this.selectedItems = [...this.archiveCategoryBaseSelectedItems];
        this.confirmedArchiveItemIds = new Set(this.archiveCategoryBaseConfirmedIds);
        this.refreshCurrentItemAfterArchiveChange();
        this.publishMirrorState();
        this.voiceStatus = 'The previous outfit has been restored.';
        this.speak(this.voiceStatus);
      }
    );
  }

  private commitCategorySuggestion(expectedId?: string): void {
    if (this.categoryCommitInProgress) return;
    const kind = this.archiveCategoryBrowseKind;
    const selected = kind
      ? this.selectedItems.find(item => this.overlayKindForItem(item) === kind)
      : undefined;
    if (!selected || (expectedId && String(selected.id) !== expectedId)) {
      this.voiceStatus = `Preview a ${this.archiveCategoryBrowseLabel} first, then say “keep this for this outfit”.`;
      this.speak(this.voiceStatus);
      return;
    }

    const selectedId = String(selected.id);
    const activeOutfit = this.activeArchiveOutfitId
      ? this.archiveOutfits.find(outfit => outfit.id === this.activeArchiveOutfitId)
      : undefined;
    if (this.activeArchiveOutfitId && !activeOutfit) {
      this.restoreCategoryBrowseBase();
      this.voiceStatus = 'I could not find the saved outfit to update. Your previous look has been restored.';
      this.statusMessage = this.voiceStatus;
      this.speak(this.voiceStatus);
      return;
    }
    if (kind && activeOutfit) {
      const nextGarmentIds: string[] = [];
      let replacedSlot = false;
      let replacedFirstGarment = false;
      for (const garmentId of activeOutfit.garmentIds) {
        const garment = this.archiveItems.find(item => String(item.id) === String(garmentId));
        const sameSlot = String(garmentId) === this.archiveCategoryOriginalItemId
          || (!!garment && this.overlayKindForItem(this.toMirrorItem(garment)) === kind);
        if (sameSlot) {
          if (!replacedSlot) {
            nextGarmentIds.push(selectedId);
            replacedSlot = true;
          }
          if (garmentId === activeOutfit.garmentIds[0]) replacedFirstGarment = true;
          continue;
        }
        nextGarmentIds.push(garmentId);
      }
      if (!replacedSlot) nextGarmentIds.push(selectedId);

      const updatedOutfit: ArchiveOutfit = {
        ...activeOutfit,
        garmentIds: [...new Set(nextGarmentIds)],
        coverImage: replacedFirstGarment ? selected.image : activeOutfit.coverImage || selected.image
      };
      if (updatedOutfit.garmentIds.join('|') !== activeOutfit.garmentIds.join('|')
        || updatedOutfit.coverImage !== activeOutfit.coverImage) {
        this.persistCategoryOutfitReplacement(activeOutfit, updatedOutfit, selectedId);
        return;
      }
    }

    this.finishCategorySuggestionCommit(selectedId);
  }

  private persistCategoryOutfitReplacement(
    previousOutfit: ArchiveOutfit,
    updatedOutfit: ArchiveOutfit,
    selectedId: string
  ): void {
    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    const outfitUrl = `${environment.host}/api/archive/state/${encodeURIComponent(userId)}/outfits/${encodeURIComponent(previousOutfit.id)}`;
    this.categoryCommitInProgress = true;
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.voiceStatus = `Updating ${previousOutfit.name} with the new ${this.archiveCategoryBrowseLabel}…`;
    this.http.put<ArchiveOutfit>(outfitUrl, updatedOutfit).subscribe({
      next: savedOutfit => this.zone.run(() => {
        this.categoryCommitInProgress = false;
        const saved = { ...updatedOutfit, ...savedOutfit, id: savedOutfit?.id || previousOutfit.id };
        this.archiveOutfits = this.archiveOutfits.map(outfit => outfit.id === saved.id ? saved : outfit);
        this.sockets.publish('archive:state', { _id: userId, outfits: this.archiveOutfits });
        this.finishCategorySuggestionCommit(selectedId);
      }),
      error: error => this.zone.run(() => {
        this.categoryCommitInProgress = false;
        this.restoreCategoryBrowseBase();
        this.publishMirrorState();
        this.voiceStatus = `Could not update ${previousOutfit.name}; the previous outfit has been restored. ${this.describeArchiveSaveError(error)}`;
        this.statusMessage = this.voiceStatus;
        this.speak(this.voiceStatus);
      })
    });
  }

  private restoreCategoryBrowseBase(): void {
    this.selectedItems = [...this.archiveCategoryBaseSelectedItems];
    this.confirmedArchiveItemIds = new Set(this.archiveCategoryBaseConfirmedIds);
    this.refreshCurrentItemAfterArchiveChange();
  }

  private finishCategorySuggestionCommit(selectedId: string): void {
    const selected = this.selectedItems.find(item => String(item.id) === selectedId);
    if (!selected) return;
    this.confirmedArchiveItemIds.add(selectedId);
    this.archiveCategoryBaseSelectedItems = [...this.selectedItems];
    this.archiveCategoryBaseConfirmedIds = new Set(this.confirmedArchiveItemIds);
    this.pendingVoiceQuestion = null;
    this.voiceQuestion = null;
    this.pendingVoiceResponseExpiresAt = 0;
    this.voiceStatus = `Keeping ${selected.name} in this outfit.`;
    this.statusMessage = this.voiceStatus;
    this.publishMirrorState();
    this.speak(this.voiceStatus);
  }

  private advanceRecommendation(): void {
    const recommendations = this.recommendedArchiveItems;
    if (recommendations.length === 0) {
      return;
    }

    const nextIndex = this.recommendationIndex < 0 ? 0 : this.recommendationIndex + 1;
    if (nextIndex >= recommendations.length) {
      this.closeRecommendations();
      this.voiceStatus = 'No more recommendations. Your original look has been restored.';
      this.speak(this.voiceStatus);
      return;
    }

    const item = recommendations[nextIndex];
    this.previewRecommendation(item, nextIndex);
  }

  private selectItem(item: WardrobeItem): void {
    const mirrorItem = this.toMirrorItem(item);
    const slot = this.overlaySlotFor(mirrorItem);
    this.selectedItems = [
      ...this.selectedItems.filter(selected =>
        this.confirmedArchiveItemIds.has(String(selected.id))
        || this.overlaySlotFor(selected) !== slot
      ),
      mirrorItem
    ];
    this.setCurrentItem(mirrorItem);
    this.publishMirrorState();
  }

  private toMirrorItem(item: WardrobeItem): MirrorItem {
    return {
      id: String(item.id),
      name: item.name,
      category: item.category,
      slot: item.slot,
      color: item.color,
      image: item.image,
      designer: item.designer,
      price: item.price
    };
  }

  private setCurrentItem(item: MirrorItem): void {
    this.itemId = item.id;
    this.itemName = item.name;
    this.itemCategory = item.category;
    this.itemColor = item.color;
    this.itemImage = item.image;
    this.refreshSavedState();
  }

  private removeItemFromLook(id: string): void {
    this.confirmedArchiveItemIds.delete(id);
    this.selectedItems = this.selectedItems.filter(item => item.id !== id);
    if (this.itemId === id) {
      const currentItem = this.selectedItems[this.selectedItems.length - 1];
      if (currentItem) {
        this.setCurrentItem(currentItem);
      } else {
        this.clearCurrentItem();
      }
      this.publishMirrorState();
      return;
    }
    this.refreshSavedState();
    this.publishMirrorState();
  }

  private publishMirrorState(cameraRequested = this.cameraActive): void {
    this.sockets.publish('mirror:state:update', {
      source: 'desktop',
      selectedItems: this.selectedItems,
      cameraRequested,
      launch: false
    });
  }

  private clearCurrentItem(): void {
    this.itemId = '';
    this.itemName = '';
    this.itemCategory = '';
    this.itemColor = '';
    this.itemImage = '';
    this.refreshSavedState();
  }

  private refreshArchiveItems(): boolean {
    if (this.archiveRefreshSubscription) {
      return true;
    }

    const userId = localStorage.getItem('the-archive-user-id') || 'default';
    this.archiveRefreshSubscription = forkJoin([
      this.http.get<any[]>(`${environment.host}/api/archive/content?type=garment`),
      this.http.get<ArchiveLook[]>(`${environment.host}/api/archive/content?type=look`),
      this.http.get<any>(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}`)
    ]).subscribe({
      next: ([entries, looks, state]) => this.zone.run(() => {
        this.archiveRefreshSubscription = undefined;
        this.archiveItemsLoaded = true;
        this.savedLookKeys = new Set((state?.savedLooks || []).map((look: any) => look.key));
        this.archiveBoards = Array.isArray(state?.boards) ? state.boards : [];
        this.archiveOutfits = Array.isArray(state?.outfits) ? state.outfits : [];
        this.archiveLooks = looks.map((look: any) => ({
          ...look,
          image: look.image?.startsWith('/') ? `${environment.host}${look.image}` : look.image
        }));
        this.likedItemIds = new Set((state?.likedIds || []).map((id: unknown) => String(id)));
        this.archiveItemIds = new Set([
          ...(state?.likedIds || []),
          ...(state?.savedItemIds || []),
          ...(state?.wardrobeItemIds || [])
        ].map((id: unknown) => String(id)));
        this.archiveItems = entries.map((item: any) => ({
          id: String(item.id), name: item.name, designer: item.designer || '', slot: item.slot,
          category: item.category || 'Accessories', color: item.color || '', price: item.price || '',
          image: item.image?.startsWith('/') ? `${environment.host}${item.image}` : item.image,
          saved: this.archiveItemIds.has(String(item.id))
        }));
        const pendingArchiveViewPreview = this.pendingArchiveViewPreview;
        this.pendingArchiveViewPreview = null;
        if (pendingArchiveViewPreview
          && this.archivePanelOpen
          && this.archiveView === pendingArchiveViewPreview) {
          if (!this.previewInitialArchiveEntry()) {
            this.voiceStatus = pendingArchiveViewPreview === 'items'
              ? 'Your archive has no saved pieces yet.'
              : 'You do not have any saved outfits yet.';
            this.speak(this.voiceStatus);
          }
        }
        if (this.pendingCategoryBrowsePreview && this.archiveCategoryBrowseKind) {
          this.pendingCategoryBrowsePreview = false;
          this.previewInitialCategoryCandidate();
        }
        const pendingBoardCommand = this.pendingArchiveBoardCommand;
        this.pendingArchiveBoardCommand = null;
        if (pendingBoardCommand) {
          this.openArchiveBoardByName(pendingBoardCommand);
        }
        const pendingCommand = this.pendingArchiveVoiceCommand;
        this.pendingArchiveVoiceCommand = null;
        if (pendingCommand) {
          this.handleVoiceItemCommand(pendingCommand);
        }
        const pendingSaveItemQuery = this.pendingArchiveSaveItemQuery;
        this.pendingArchiveSaveItemQuery = null;
        if (pendingSaveItemQuery) {
          this.beginArchiveItemSave(pendingSaveItemQuery);
        }
        const pendingSaveDestination = this.pendingArchiveSaveDestinationCommand;
        this.pendingArchiveSaveDestinationCommand = null;
        if (pendingSaveDestination) {
          this.handleArchiveSaveDestination(pendingSaveDestination);
        } else if (this.pendingArchiveSave && !this.pendingArchiveSavePrompted) {
          this.askArchiveSaveDestination();
        }
        const pendingRecommendationQuery = this.pendingRecommendationQuery;
        this.pendingRecommendationQuery = null;
        if (pendingRecommendationQuery) {
          this.searchArchive(pendingRecommendationQuery);
        }
      }),
      error: () => this.zone.run(() => {
        this.archiveRefreshSubscription = undefined;
        this.archiveItemsLoaded = false;
        this.pendingArchiveVoiceCommand = null;
        this.pendingArchiveBoardCommand = null;
        this.pendingArchiveViewPreview = null;
        this.archiveItems = [];
        this.archiveBoards = [];
        this.archiveOutfits = [];
        this.archiveLooks = [];
        this.likedItemIds.clear();
        this.archiveItemIds.clear();
        this.voiceStatus = 'Shared archive is unavailable. Check the backend connection.';
      })
    });
    return true;
  }

  private migrateLegacyArchive(): void {
    const wardrobeKey = 'the-archive.wardrobe-items.v1';
    const looksKey = 'the-archive.saved-looks.v1';
    try {
      const rawItems = localStorage.getItem(wardrobeKey);
      const rawLooks = localStorage.getItem(looksKey);
      if (!rawItems && !rawLooks) return;
      const wardrobeItems = rawItems ? JSON.parse(rawItems) : [];
      const savedLooks = rawLooks ? JSON.parse(rawLooks) : [];
      if (!Array.isArray(wardrobeItems) || !Array.isArray(savedLooks)) throw new Error('Legacy archive data is invalid.');
      const userId = localStorage.getItem('the-archive-user-id') || 'default';
      this.http.post(`${environment.host}/api/archive/state/${encodeURIComponent(userId)}/migrate`, { wardrobeItems, savedLooks })
        .subscribe({
          next: () => { localStorage.removeItem(wardrobeKey); localStorage.removeItem(looksKey); this.refreshArchiveItems(); },
          error: () => { this.voiceStatus = 'Could not move this browser archive to the shared database.'; }
        });
    } catch (error) {
      this.voiceStatus = `Local archive could not be migrated: ${this.describeError(error)}`;
    }
  }

  private extractArchiveQuery(command: string): string {
    const match = command.match(
      /\b(?:suggest|recommend|find|show)(?:\s+me)?\s+(.+)|\b(?:search|look)\s+(?:(?:through\s+)?(?:(?:my|the)\s+)?archive\s+)?for\s+(.+)/
    );
    return (match?.[1] ?? match?.[2] ?? '').trim();
  }

  private getSearchTerms(query: string): string[] {
    const stopWords = new Set(['a', 'an', 'and', 'for', 'in', 'me', 'my', 'of', 'please', 'some', 'the', 'to']);
    return this.normalizeArchiveText(query)
      .split(' ')
      .filter(term => term.length > 1 && !stopWords.has(term));
  }

  private matchesArchiveItem(item: WardrobeItem, terms: string[]): boolean {
    const itemWords = new Set(this.normalizeArchiveText(
      `${item.name} ${item.designer} ${item.category} ${item.color}`
    ).split(' '));
    const alternatives: Record<string, string[]> = {
      blue: ['blue', 'navy', 'midnight'],
      brown: ['brown', 'espresso'],
      frame: ['frame', 'frames', 'glasses', 'eyewear'],
      frames: ['frame', 'frames', 'glasses', 'eyewear'],
      green: ['green', 'olive', 'pistachio'],
      glasses: ['frame', 'frames', 'glasses', 'eyewear'],
      lunettes: ['frame', 'frames', 'glasses', 'eyewear', 'lunettes'],
      pistashio: ['pistashio', 'pistachio'],
      shirt: ['shirt', 'tshirt', 'tee', 'top'],
      shoe: ['shoe', 'loafer', 'sneaker', 'boot'],
      tshirt: ['tshirt', 'shirt', 'tee', 'top'],
      white: ['white', 'ivory', 'cream']
    };

    return terms.every(term =>
      (alternatives[term] ?? [term]).some(alternative => itemWords.has(alternative))
    );
  }

  private normalizeArchiveText(value: string): string {
    return value.toLowerCase()
      .replace(/\bt[\s-]*shirts?\b/g, ' tshirt ')
      .replace(/\btees?\b/g, ' tshirt ')
      .replace(/\bshirts?\b/g, ' shirt ')
      .replace(/\bshoes\b/g, ' shoe ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  private normalizeVoiceText(value: string): string {
    return value.toLowerCase().normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[’'`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private cameraZoomTargetFor(value: string): CameraZoomTarget | null {
    const target = value.replace(/^(?:(?:my|the|mes|mon|ma|les|le|la)\s+|l['’]?\s*)/, '').trim();
    const targets: Record<string, CameraZoomTarget> = {
      face: 'face',
      head: 'face',
      eyes: 'face',
      glasses: 'face',
      visage: 'face',
      tete: 'face',
      yeux: 'face',
      'upper body': 'upperBody',
      chest: 'upperBody',
      torso: 'upperBody',
      shirt: 'upperBody',
      top: 'upperBody',
      jacket: 'upperBody',
      coat: 'upperBody',
      poitrine: 'upperBody',
      torse: 'upperBody',
      waist: 'waist',
      hips: 'waist',
      taille: 'waist',
      hanches: 'waist',
      arms: 'arms',
      hands: 'arms',
      bras: 'arms',
      mains: 'arms',
      legs: 'legs',
      'lower body': 'legs',
      trousers: 'legs',
      pants: 'legs',
      jeans: 'legs',
      skirt: 'legs',
      jambes: 'legs',
      pantalon: 'legs',
      pantalons: 'legs',
      jupe: 'legs',
      shoe: 'shoes',
      shoes: 'shoes',
      foot: 'shoes',
      feet: 'shoes',
      chaussure: 'shoes',
      chaussures: 'shoes',
      pied: 'shoes',
      pieds: 'shoes',
      body: 'body',
      'full body': 'body',
      corps: 'body',
      'corps entier': 'body'
    };
    return targets[target] ?? null;
  }

  private informationPositionFor(value: string): InformationPosition | null {
    switch (value) {
      case 'left':
      case 'right':
      case 'top':
      case 'bottom':
        return value;
      default:
        return null;
    }
  }

  private toEnglishVoiceCommand(command: string): string {
    const recommendation = command.match(/^(?:recommend(?:\s+me)?|suggest(?:\s+me)?)\s+(.+)$/);
    if (recommendation) return `suggest ${recommendation[1]}`;
    if (/^(oui|ouais|exactement|c est ca)$/.test(command)) return 'yes';
    if (/^(non|nan)$/.test(command)) return 'no';
    if (/^(?:dezoome|dezoomer|dezoom|dezoomez|reviens? a la normale|retour a la normale)$/.test(command)) return 'zoom out';
    const frenchZoom = command.match(/^(?:zoom|zoome|zoomer)\s+(?:sur|vers)\s+(.+)$/);
    if (frenchZoom) return `zoom on ${frenchZoom[1]}`;
    const frenchInformationPosition = command.match(/^(?:(?:deplace|deplacez|deplacer|mets|met|mettez|place|placez|positionne|positionnez|affiche|affichez|montre|montrez)\s+)?(?:les?\s+)?(?:infos?|informations?)(?:\s+panel)?\s+(?:(?:a|au|sur|en|vers)\s+)?(?:la\s+)?(gauche|droite|haut|bas|dessus|dessous)$/);
    if (frenchInformationPosition) {
      const direction = frenchInformationPosition[1];
      const position = direction === 'gauche'
        ? 'left'
        : direction === 'droite'
          ? 'right'
          : direction === 'haut' || direction === 'dessus'
            ? 'top'
            : 'bottom';
      return `move information to ${position}`;
    }
    if (/\b(?:demarre|active|allume|lance)\b.*\b(?:camera|miroir)\b/.test(command)) return 'turn on camera';
    if (/\b(?:arrete|eteins|desactive|coupe)\b.*\b(?:camera|miroir)\b/.test(command)) return 'turn off camera';
    if (/\b(?:sauvegarde|enregistre)\b.*\b(?:look|tenue|ensemble)\b/.test(command)) return 'save this look';
    const add = command.match(/^(?:ajoute|ajouter|mets|met)\s+(.+?)(?:\s+(?:a|dans|sur)\s+(?:(?:mon|ma|le|la)\s+)?(?:look|tenue|ensemble|miroir))?$/);
    if (add) return `add ${add[1]}`;
    const remove = command.match(/^(?:enleve|retire|supprime)\s+(.+?)(?:\s+(?:de|du|dans)\s+(?:(?:mon|ma|le|la)\s+)?(?:look|tenue|ensemble|miroir))?$/);
    if (remove) return `remove ${remove[1]}`;
    const search = command.match(/^(?:cherche|trouve|montre)\s+(.+)$/);
    if (search) return `suggest ${search[1]}`;
    return command;
  }

  private isYes(command: string): boolean {
    return /^(?:yes|yeah|yep|correct|right|okay|ok|oui|ouais|exactement)\b/.test(command)
      || /^(?:please\s+)?(?:keep|leave|put|wear)\s+(?:it|that|this|them|these|those)(?:\s+(?:on|there|in\s+(?:my\s+)?look))?(?:\s+(?:permanently|for\s+good))?$/.test(command)
      || /^(?:please\s+)?keep\s+(?:the\s+)?[a-z0-9][a-z0-9 -]*\s+on(?:\s+(?:permanently|for\s+good))?$/.test(command)
      || /^(?:please\s+)?keep\s+.+\s+(?:for|in|on)\s+(?:this|the)\s+outfit(?:\s+please)?$/.test(command)
      || /^change\s+(?:the\s+)?(?:pants?|trousers|jeans|shorts|skirts?|bottoms|shirts?|t\s*shirts?|tshirts?|tops?|blouses?|sweaters?|knits?|jackets?|coats?|outerwear|dresses?|gowns?|shoes|boots?|sneakers?|bags?|glasses|frames|accessories)(?:\s+for\s+(?:this|the)\s+(?:outfit|one))?$/.test(command);
  }

  private isNo(command: string): boolean {
    return /^(no|nope|not really|incorrect|skip|non|nan)\b/.test(command);
  }

  private speak(_message: string): void {
    return;
  }

  private describeVoiceError(error: string): string {
    if (error === 'not-allowed' || error === 'service-not-allowed') {
      return 'Microphone access was denied. Allow it in your browser settings, then try again.';
    }
    if (error === 'no-speech') {
      return 'No speech was detected. Try speaking again.';
    }
    if (error === 'audio-capture') {
      return 'No microphone was found on this device.';
    }
    if (error === 'network') {
      return 'The browser speech service lost its network connection. Listening will reconnect automatically.';
    }
    return `Voice recognition error: ${error}.`;
  }

  private refreshSavedState(): void {
    if (this.selectedItems.length === 0) {
      this.saved = false;
      return;
    }

    this.saved = this.savedLookKeys.has(this.lookKey);
  }

  private createFaceLandmarker(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, delegate: 'GPU' | 'CPU'): Promise<FaceLandmarker> {
    return FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1
    });
  }

  private createPoseLandmarker(vision: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>, delegate: 'GPU' | 'CPU'): Promise<PoseLandmarker> {
    return PoseLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: POSE_MODEL_URL, delegate },
      runningMode: 'VIDEO',
      numPoses: 1
    });
  }

  private cameraZoomCenter(): Point {
    const fallback: Record<CameraZoomTarget, Point> = {
      face: { x: this.videoWidth / 2, y: this.videoHeight * 0.16 },
      upperBody: { x: this.videoWidth / 2, y: this.videoHeight * 0.36 },
      waist: { x: this.videoWidth / 2, y: this.videoHeight * 0.55 },
      arms: { x: this.videoWidth / 2, y: this.videoHeight * 0.48 },
      legs: { x: this.videoWidth / 2, y: this.videoHeight * 0.74 },
      shoes: { x: this.videoWidth / 2, y: this.videoHeight * 0.92 },
      body: { x: this.videoWidth / 2, y: this.videoHeight / 2 }
    };
    const target = this.cameraZoomTarget;
    if (!target) return fallback.body;

    const average = (indices: number[]): Point | null => {
      const points = indices.map(index => this.posePoint(index)).filter((point): point is Point => point !== null);
      if (!points.length) return null;
      return {
        x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
        y: points.reduce((sum, point) => sum + point.y, 0) / points.length
      };
    };

    switch (target) {
      case 'face':
        return this.posePoint(0) ?? this.facePoint(1) ?? fallback.face;
      case 'upperBody': {
        const shoulders = average([11, 12]);
        const hips = average([23, 24]);
        if (shoulders && hips) {
          return {
            x: (shoulders.x + hips.x) / 2,
            y: shoulders.y + (hips.y - shoulders.y) * 0.3
          };
        }
        return shoulders ?? fallback.upperBody;
      }
      case 'waist':
        return average([23, 24]) ?? fallback.waist;
      case 'arms':
        return average([11, 12, 13, 14, 15, 16]) ?? fallback.arms;
      case 'legs':
        return average([23, 24, 25, 26, 27, 28]) ?? fallback.legs;
      case 'shoes':
        return average([27, 28, 31, 32]) ?? fallback.shoes;
      case 'body':
        return average([11, 12, 23, 24, 25, 26, 27, 28]) ?? fallback.body;
    }
    return fallback.body;
  }

  private detectFrame = (): void => {
    if (!this.cameraActive || !this.mediaStream) {
      return;
    }

    const video = this.cameraVideo?.nativeElement;
    const now = performance.now();
    if (
      video
      && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      && video.currentTime !== this.lastVideoTime
      && now - this.lastDetectionTime >= 80
      && this.faceLandmarker
      && this.poseLandmarker
    ) {
      this.lastVideoTime = video.currentTime;
      this.lastDetectionTime = now;
      try {
        const faceResult = this.faceLandmarker.detectForVideo(video, now);
        const poseResult = this.poseLandmarker.detectForVideo(video, now);
        const face = faceResult.faceLandmarks[0] ?? [];
        const pose = poseResult.landmarks[0] ?? [];
        this.zone.run(() => {
          this.faceLandmarks = face;
          this.poseLandmarks = pose;
          this.faceDetected = face.length > 0;
          this.bodyDetected = [11, 12, 23, 24].every(index => (pose[index]?.visibility ?? 0) > 0.35);
          this.detectRecommendationSwipe(pose, now);
          this.statusMessage = this.detectionStatus;
        });
      } catch (error) {
        this.zone.run(() => {
          this.errorMessage = `Tracking stopped: ${this.describeError(error)}`;
          this.stopCamera();
        });
        return;
      }
    }

    this.animationFrame = requestAnimationFrame(this.detectFrame);
  };

  private get detectionStatus(): string {
    if (this.selectedItems.length === 0) {
      return 'Face and body tracking is live; choose an item to try on.';
    }
    const requiresFace = this.selectedItems.some(item => this.overlayKindForItem(item) === 'glasses');
    const requiresBody = this.selectedItems.some(item => this.overlayKindForItem(item) !== 'glasses');
    if (requiresFace && !this.faceDetected) {
      return 'Face not detected. Look at the camera and move a little closer.';
    }
    if (requiresBody && !this.bodyDetected) {
      return 'Body not detected. Step back so you are visible in the frame.';
    }
    return 'Try-on active · landmarks updating live.';
  }

  private createLens(firstIndex: number, secondIndex: number): Lens | null {
    const first = this.facePoint(firstIndex);
    const second = this.facePoint(secondIndex);
    if (!first || !second) {
      return null;
    }

    const eyeWidth = Math.hypot(second.x - first.x, second.y - first.y);
    return {
      cx: (first.x + second.x) / 2,
      cy: (first.y + second.y) / 2,
      rx: eyeWidth * 0.7,
      ry: eyeWidth * 0.49
    };
  }

  private facePoint(index: number): Point | null {
    const landmark = this.faceLandmarks[index];
    return landmark ? { x: landmark.x * this.videoWidth, y: landmark.y * this.videoHeight } : null;
  }

  private posePoint(index: number): Point | null {
    const landmark = this.poseLandmarks[index];
    if (!landmark || (landmark.visibility ?? 1) < 0.35) {
      return null;
    }
    return { x: landmark.x * this.videoWidth, y: landmark.y * this.videoHeight };
  }

  private asPoints(points: Point[]): string {
    return points.map(point => `${point.x},${point.y}`).join(' ');
  }

  private async waitForVideoSize(video: HTMLVideoElement): Promise<void> {
    if (video.videoWidth > 0 && video.videoHeight > 0) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadedmetadata', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('The video stream could not be played.')), { once: true });
    });
  }

  private describeCameraError(error: unknown): string {
    if (error instanceof DOMException) {
      if (error.name === 'NotAllowedError') {
        return this.voiceSupported
          ? 'Camera or microphone permission was denied. Allow both in your browser settings, then try again.'
          : 'Camera access was denied. Allow camera access in your browser settings, then try again.';
      }
      if (error.name === 'SecurityError') {
        return 'The camera and microphone require HTTPS or localhost and permission in your browser settings.';
      }
      if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        return this.voiceSupported ? 'No camera or microphone was found on this device.' : 'No webcam was found on this device.';
      }
      if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        return 'The webcam is already in use by another application.';
      }
    }
    return this.describeError(error);
  }

  private describeError(error: unknown): string {
    return error instanceof Error ? error.message : 'unknown error';
  }
}
