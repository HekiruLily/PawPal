import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { Image, Text } from 'react-native';
import { GroomerAvatar } from '../src/components/GroomerAvatar';
import { BASE_URL } from '../src/config';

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

test('versioned staff photos try a thumbnail, then the original before initials', async () => {
  const url = 'https://res.cloudinary.com/demo/image/upload/v123/staff.png';
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(
      <GroomerAvatar
        groomer={{ name: 'An', imageURL: url }}
        initials="A"
        size={38}
      />,
    );
  });
  const photo = () => tree.root.findByType(Image).props;
  expect(photo().source.uri).toContain('/c_limit,w_180,h_180,q_auto/v123/');
  await act(() => photo().onError());
  expect(photo().source.uri).toBe(url);
  await act(() => photo().onError());
  expect(tree.root.findByType(Text).props.children).toBe('A');
  await act(() => tree.unmount());
});

test('legacy placeholder falls back to initials while uploaded path resolves against BASE_URL', async () => {
  const render = (imageURL: string) => (
    <GroomerAvatar
      groomer={{ name: 'Minh Anh', imageURL }}
      size={40}
      initials="MA"
    />
  );
  let tree!: Renderer.ReactTestRenderer;
  await act(() => {
    tree = Renderer.create(render('/assets/images/no-user.png'));
  });
  expect(tree.root.findByType(Text).props.children).toBe('MA');
  await act(() => tree.update(render('/uploads/staff-1.jpg')));
  expect(tree.root.findByType(Image).props.source.uri).toBe(
    `${BASE_URL.replace(/\/$/, '')}/uploads/staff-1.jpg`,
  );
  await act(() => tree.root.findByType(Image).props.onError());
  expect(tree.root.findByType(Text).props.children).toBe('MA');
  await act(() => tree.unmount());
});
