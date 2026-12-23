import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors, sizes, ui } from '../theme';
import { fonts } from '../theme/typography';
import { ActionButton } from './ActionButton';

const slides = [
  {
    action: 'booking',
    title: ['Chăm sóc', 'bé cưng'],
    button: 'Đặt lịch',
    icon: 'calendar',
    image: require('../../assets/images/boarding.jpg'),
  },
  {
    action: 'services',
    title: ['Dịch vụ', 'chăm sóc'],
    button: 'Xem dịch vụ',
    icon: 'scissors',
    image: require('../../assets/images/spa.jpg'),
  },
  {
    action: 'pets',
    title: ['Hồ sơ', 'thú cưng'],
    button: 'Xem thú cưng',
    icon: 'heart',
    image: require('../../assets/images/ear.jpg'),
  },
] as const;

type Props = {
  name: string;
  actions: Record<(typeof slides)[number]['action'], () => void>;
};

export function HomeHeroCarousel({ name, actions }: Props) {
  const reducedMotion = useReducedMotion();
  const scrollView = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const currentPage = useRef(0);
  const [activePage, setActivePage] = useState(0);
  const [pageWidth, setPageWidth] = useState(0);
  const titleSize = Math.max(24, Math.min(36, pageWidth * 0.086));

  useLayoutEffect(() => {
    if (pageWidth > 0) {
      scrollView.current?.scrollTo({
        x: currentPage.current * pageWidth,
        animated: false,
      });
    }
  }, [pageWidth]);

  function selectPage(index: number) {
    currentPage.current = index;
    setActivePage(index);
  }

  function scrollToPage(index: number) {
    if (pageWidth <= 0) return;
    scrollView.current?.scrollTo({
      x: index * pageWidth,
      animated: !reducedMotion,
    });
    selectPage(index);
  }

  function settlePage({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    if (pageWidth <= 0) return;
    const index = Math.round(nativeEvent.contentOffset.x / pageWidth);
    selectPage(Math.max(0, Math.min(slides.length - 1, index)));
  }

  return (
    <View>
      <View
        style={styles.viewport}
        onLayout={({ nativeEvent }) => setPageWidth(nativeEvent.layout.width)}
      >
        <ScrollView
          ref={scrollView}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={settlePage}
        >
          {pageWidth > 0 &&
            slides.map((slide, index) => (
              <View
                key={slide.action}
                style={[styles.card, { width: pageWidth }]}
                accessibilityElementsHidden={index !== activePage}
                importantForAccessibility={
                  index === activePage ? 'auto' : 'no-hide-descendants'
                }
              >
                <View style={styles.copy}>
                  {index === 0 ? (
                    <Text style={styles.greeting}>Chào {name}!</Text>
                  ) : null}
                  <Text
                    accessibilityRole="header"
                    style={[
                      styles.headline,
                      {
                        fontSize: titleSize,
                        lineHeight: Math.ceil(titleSize * 1.1),
                      },
                    ]}
                  >
                    {slide.title.join('\n')}
                  </Text>
                  <ActionButton
                    title={slide.button}
                    accessibilityLabel={`${slide.button} từ banner`}
                    icon={slide.icon}
                    size="small"
                    onPress={actions[slide.action]}
                  />
                </View>
                <View style={styles.photo}>
                  <Image source={slide.image} style={styles.image} />
                </View>
              </View>
            ))}
        </ScrollView>
      </View>
      <View style={styles.pager}>
        {slides.map((slide, index) => (
          <Pressable
            key={slide.action}
            style={styles.pageButton}
            accessibilityRole="button"
            accessibilityLabel={`Banner ${index + 1} trên ${slides.length}, ${slide.title.join(' ')}`}
            accessibilityState={{ selected: index === activePage }}
            onPress={() => scrollToPage(index)}
          >
            <View
              style={[styles.dot, index === activePage && styles.activeDot]}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: { minHeight: 190, borderRadius: 23, overflow: 'hidden' },
  card: {
    minHeight: 190,
    backgroundColor: colors.hero,
    experimental_backgroundImage: colors.heroGradient,
    flexDirection: 'row',
    alignItems: 'center',
  },
  copy: {
    flex: 1.12,
    paddingLeft: 16,
    paddingVertical: 15,
    alignItems: 'flex-start',
    gap: 10,
  },
  greeting: { fontSize: 12, color: colors.heroInk, fontFamily: fonts.semibold },
  headline: {
    fontFamily: 'NotoSerifDisplay-Regular',
    letterSpacing: -1.4,
    color: colors.heroInk,
  },
  photo: {
    flex: 1,
    height: 170,
    margin: 10,
    borderTopLeftRadius: 95,
    borderTopRightRadius: 95,
    borderBottomLeftRadius: 15,
    borderBottomRightRadius: 15,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  pager: { ...ui.row, justifyContent: 'center' },
  pageButton: {
    width: sizes.touch,
    height: sizes.touch,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.muted },
  activeDot: { width: 24, backgroundColor: colors.tealDark },
});
