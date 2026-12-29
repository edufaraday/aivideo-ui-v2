/* A question handed to AVA from somewhere in the product (a widget, a lesson): it becomes a conversation, kept under
   Chats like any other. */
import { actions } from '@/data/store';
import type { Place } from '@/data/types';
import { isPhone, side } from '@/shell/side';
import { navigate, routes } from '@/app/router';
import { titleFrom } from '@/screens/home/intents';
import { avaSend } from './engine';

export function askAva(text: string) {
  const id = actions.createTalk({ title: titleFrom(text, 'New chat') });
  navigate(routes.talk(id));
  avaSend(id, text);
}

/** The same, without leaving the page: the conversation opens beside it and knows the place it was asked from. */
export function askBeside(text: string, place?: Place) {
  const id = actions.createTalk({ title: titleFrom(text, 'New chat'), place });
  // a phone has no room beside the page: there the conversation is the page
  if (isPhone()) navigate(routes.talk(id));
  else { side.setTalk(id); side.setFree(true); }
  avaSend(id, text);
}
