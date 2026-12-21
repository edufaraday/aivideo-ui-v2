/* A question handed to AVA from somewhere in the product (a widget, a lesson): it becomes a conversation, kept under
   Chats like any other. */
import { actions } from '@/data/store';
import { navigate, routes } from '@/app/router';
import { titleFrom } from '@/screens/home/intents';
import { avaSend } from './engine';

export function askAva(text: string) {
  const id = actions.createTalk({ title: titleFrom(text, 'New chat') });
  navigate(routes.talk(id));
  avaSend(id, text);
}
