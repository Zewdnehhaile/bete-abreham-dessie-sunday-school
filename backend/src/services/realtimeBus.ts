import { EventEmitter } from 'events';

export type RealtimeTopic =
  | 'students'
  | 'attendance'
  | 'alumni'
  | 'config'
  | 'lessons'
  | 'tickets'
  | 'broadcasts'
  | 'channel_posts'
  | 'gallery'
  | 'users';

class RealtimeBus extends EventEmitter {
  publish(topic: RealtimeTopic): void {
    this.emit('update', { topic, timestamp: Date.now() });
  }
}

export const realtimeBus = new RealtimeBus();
realtimeBus.setMaxListeners(200);
