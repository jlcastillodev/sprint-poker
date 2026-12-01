import type { Connection } from '@/lib/room';
import type { ServerMessage } from '@/lib/types';

export class FakeConnection implements Connection {
  messages: ServerMessage[] = [];
  closed = false;

  send(message: ServerMessage): void {
    this.messages.push(message);
  }

  close(): void {
    this.closed = true;
  }

  last(): ServerMessage | undefined {
    return this.messages[this.messages.length - 1];
  }

  ofType<T extends ServerMessage['type']>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.messages.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);
  }

  selfId(): string {
    const state = this.ofType('SESSION_STATE')[0];
    if (!state) {
      throw new Error('Connection never joined');
    }
    return state.selfId;
  }
}
