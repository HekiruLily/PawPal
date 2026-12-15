import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Image, Text } from 'react-native';
import { GroomerAvatar } from '../src/components/GroomerAvatar';

test('staff photo falls back to initials on error and retries a new URL', async () => {
  const render = (imageURL: string) => (
    <GroomerAvatar groomer={{ name: 'An', imageURL }} size={40} initials="A" />
  );
  const url = 'https://res.cloudinary.com/demo/image/upload/photo.png';
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(render(''));
  });
  expect(tree.root.findByType(Text).props.children).toBe('A');
  await act(() => tree.update(render(url)));
  expect(tree.root.findByType(Image).props.source.uri).toBe(url);
  await act(() => tree.root.findByType(Image).props.onError());
  expect(tree.root.findByType(Text).props.children).toBe('A');
  await act(() => tree.update(render(url + '?v=2')));
  expect(tree.root.findByType(Image).props.source.uri).toBe(url + '?v=2');
  await act(() => tree.unmount());
});
