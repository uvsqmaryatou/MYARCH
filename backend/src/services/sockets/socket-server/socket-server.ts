import http, { Server } from 'http';
import io from 'socket.io';
import { Logger } from '../../../api/shared/utils/logger';
import { config, getHostDomain } from '../../../config/environment';
import mongoose from 'mongoose';
import { createHash } from 'crypto';
import { ArchiveContent, UserArchive, UserOutfit } from '../../../api/v1/archive/archive.model';

const MirrorSnapshot = mongoose.models.MirrorSnapshot || mongoose.model('MirrorSnapshot', new mongoose.Schema({
  _id: String,
  selectedItems: { type: [mongoose.Schema.Types.Mixed], default: [] },
  availableItems: { type: [mongoose.Schema.Types.Mixed], default: [] },
  cameraRequested: { type: Boolean, default: false },
  launch: { type: Boolean, default: false },
  outfitIndex: Number,
  updatedAt: Number,
  source: String
}, { versionKey: false, collection: 'mirror_snapshots' }));


export class SocketServer {
  private logger: Logger = new Logger();
  public io!: io.Server;
  private mirrorState: any = { selectedItems: [], cameraRequested: false, launch: false, updatedAt: 0 };

  constructor() {
  }

  /**
   * Start the Socket Server.
   *
   * @param {http.Server} server
   */
  public async start(server: http.Server) {
    try {
      const savedState: any = await MirrorSnapshot.findById('shared-mirror').lean();
      if (savedState) {
        delete savedState.availableItems;
        this.mirrorState = { ...savedState, launch: false, cameraRequested: false };
      }
      await MirrorSnapshot.updateOne({ _id: 'shared-mirror' }, { $unset: { availableItems: 1 } });
      // create socket io server
      this.io = new io.Server(server, { path: "/socket.io", cors: { origin: "*" } });

      // register events on connect
      this.onConnect();

      this.logger.success(`Sockets are established on path: ${getHostDomain()}`);

    } catch (e) {
      this.logger.error('Socket server failed to start', e);
    }
  }

  //#region Private methods

  /**
   * On server connection.
   */
  private onConnect() {
    this.io.on('connection', socket => {
      this.logger.debug('Connection event triggered');
      this.logger.debug("New client has connected");
      //emit welcome message from server to user
      // handshake verify function
      socket.emit("welcome", {
        message: "connection was successful",
      });
      socket.emit('mirror:state', this.mirrorState);
      this.onSubscribe(socket);
      this.onUnsubscribe(socket);
      this.onDisconnecting(socket);
      this.onClientEvent(socket);
    });
  }

  /**
   * On subscribe to a channel.
   *
   * @param {io.Socket} socket
   */
  private onSubscribe(socket: io.Socket): void {
    socket.on('subscribe', (data: any) => {
      this.logger.debug('subscribe');
    });
  }

  /**
   * On unsubscribe from a channel.
   *
   * @param {io.Socket} socket
   */
  private onUnsubscribe(socket: io.Socket): void {
    socket.on('unsubscribe', (data: any) => {
      this.logger.debug('unsubscribe');
    });
  }

  /**
   * On socket disconnecting.
   *
   * @param {io.Socket} socket
   */
  private onDisconnecting(socket: io.Socket): void {
    socket.on('disconnecting', (reason: any) => {
      this.logger.debug('disconnecting');
    });
  }

  /**
   * On client events.
   *
   * @param {io.Socket} socket
   */
  private onClientEvent(socket: io.Socket): void {
    socket.on('client:event', (data: any) => {
      if (!data || typeof data.event !== 'string') return;
      if (data.event === 'mirror:join') {
        socket.emit('mirror:state', this.mirrorState);
        return;
      }
      if (data.event === 'mirror:state:update' && data.data && typeof data.data === 'object') {
        const launch = data.data.launch === true;
        this.mirrorState = { ...this.mirrorState, ...data.data, launch: false, updatedAt: Date.now() };
        void MirrorSnapshot.updateOne({ _id: 'shared-mirror' }, { $set: this.mirrorState }, { upsert: true }).catch(error => {
          this.logger.error('Could not persist shared mirror state', error);
        });
        this.io.emit('mirror:state', { ...this.mirrorState, launch });
        return;
      }
      if (data.event === 'mirror:command' && data.data && typeof data.data === 'object') {
        this.io.emit('mirror:command', data.data);
        return;
      }
      if (data.event === 'archive:state:update' && data.data && typeof data.data === 'object') {
        const userId = typeof data.data.userId === 'string' ? data.data.userId : 'default';
        const state = data.data.state || {};
        const updates: Record<string, unknown> = {};
        for (const field of ['likedIds', 'savedItemIds', 'wardrobeItemIds']) {
          if (Array.isArray(state[field])) updates[field] = [...new Set((state[field] as unknown[]).filter((id): id is string => typeof id === 'string'))];
        }
        if (Array.isArray(state.boards) && state.boards.every((board: unknown) => {
          if (!board || typeof board !== 'object' || Array.isArray(board)) return false;
          const value = board as Record<string, unknown>;
          return typeof value.id === 'string'
            && typeof value.name === 'string'
            && Array.isArray(value.itemIds)
            && value.itemIds.every((itemId: unknown) => typeof itemId === 'string')
            && (!Array.isArray(value.items) || value.items.every((item: any) => item && ['garment', 'outfit', 'look'].includes(item.entityType) && typeof item.entityId === 'string'));
        })) {
          updates.boards = state.boards;
        }
        if (Object.keys(updates).length) {
          void UserArchive.findByIdAndUpdate(userId, { $set: updates, $setOnInsert: { _id: userId } }, { upsert: true, new: true, setDefaultsOnInsert: true })
            .lean().then(saved => this.io.emit('archive:state', saved))
            .catch(error => this.logger.error('Could not persist shared archive state', error));
        }
        return;
      }
      if (data.event === 'archive:save-look' && data.data && Array.isArray(data.data.itemIds)) {
        const userId = typeof data.data.userId === 'string' ? data.data.userId : 'default';
        const ids = [...new Set(data.data.itemIds.filter((id: unknown) => typeof id === 'string'))];
        void ArchiveContent.find({ _id: { $in: ids } }).lean().then(async items => {
          if (!items.length || items.length !== ids.length) return;
          const key = `look-${ids.slice().sort().join('-')}`;
          const look = { key, title: items.map(item => item.name).join(' + '), note: items.map(item => item.type).join(' · '), itemIds: ids, image: items[0].image };
          const garments = items.filter(item => item.type === 'garment');
          if (garments.length !== items.length) return;
          const outfit = await UserOutfit.findOneAndUpdate({ userId, legacyKey: key }, { $setOnInsert: {
            _id: `mirror-outfit-${createHash('sha1').update(key).digest('hex').slice(0, 20)}`,
            userId, legacyKey: key, name: look.title.slice(0, 100), description: 'Saved from the Smart Mirror', garmentIds: ids, coverImage: items[0].image,
          } }, { upsert: true, new: true, setDefaultsOnInsert: true });
          const saved = await UserArchive.findByIdAndUpdate(userId, { $addToSet: { savedLooks: look }, $setOnInsert: { _id: userId } }, { upsert: true, new: true, setDefaultsOnInsert: true }).lean();
          this.io.emit('archive:state', { ...saved, savedOutfitId: outfit._id });
        }).catch(error => this.logger.error('Could not save mirror look', error));
        return;
      }
      this.io.emit(data.event, data.data);
    });
  }
  //#endregion Private methods
  // --------------------------------

}

