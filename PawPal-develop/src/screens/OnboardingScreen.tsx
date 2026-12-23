import React, { useState, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  useWindowDimensions,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActionButton } from '../components/ActionButton';
import type { RootScreenProps } from '../navigation/types';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { colors, ui } from '../theme';
const slides = [
  {
    image: require('../../assets/images/haircut.jpg'),
    title: 'Chăm sóc thú cưng như người thân',
    text: 'Tắm, cắt tỉa và chăm sóc sức khỏe, do đội ngũ nhân viên giàu kinh nghiệm thực hiện.',
  },
  {
    image: require('../../assets/images/vet.jpg'),
    title: 'Đội ngũ giàu kinh nghiệm và tận tâm',
    text: 'Groomer và bác sĩ thú y luôn sẵn sàng tư vấn cho bé của bạn.',
  },
  {
    image: require('../../assets/images/intro-spa.jpg'),
    title: 'Đặt lịch chỉ trong vài chạm',
    text: 'Chọn thú cưng, dịch vụ và giờ phù hợp. Theo dõi lịch hẹn ngay trên điện thoại.',
  },
];
function PageDot({ active, reduced }: { active: boolean; reduced: boolean }) {
  const width = useRef(new Animated.Value(active ? 26 : 8)).current;
  useEffect(() => {
    const transition = Animated.timing(width, {
      toValue: active ? 26 : 8,
      duration: reduced ? 0 : 300,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: false,
    });
    transition.start();
    return () => transition.stop();
  }, [active, reduced, width]);
  return (
    <Animated.View
      style={[styles.dot, active && styles.activeDot, { width }]}
    />
  );
}
export function OnboardingScreen({ navigation }: RootScreenProps<'Intro'>) {
  return <OnboardingContent onFinish={navigation.goBack} />;
}

export function OnboardingContent({
  onFinish,
  finishing = false,
}: {
  onFinish: () => void;
  finishing?: boolean;
}) {
  const [index, setIndex] = useState(0);
  const lastPage = index === slides.length - 1;
  const { width, height } = useWindowDimensions();
  const photoHeight =
    height <= 560 ? 107 : Math.min(290, Math.max(108, height * 0.35));
  const reduced = useReducedMotion();
  const swipe = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) =>
          Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderRelease: (_, g) => {
          if (Math.abs(g.dx) > 44 && Math.abs(g.dx) > Math.abs(g.dy))
            setIndex(previous =>
              Math.max(
                0,
                Math.min(slides.length - 1, previous + (g.dx < 0 ? 1 : -1)),
              ),
            );
        },
      }),
    [],
  );
  return (
    <SafeAreaView style={ui.screen}>
      <View style={styles.top}>
        <ActionButton
          title="Bỏ qua"
          variant="text"
          size="small"
          onPress={onFinish}
          disabled={finishing}
        />
      </View>
      <ScrollView
        key={index}
        {...swipe.panHandlers}
        contentContainerStyle={[styles.content, height <= 560 && styles.short]}
      >
        <View style={[styles.photo, { height: photoHeight }]}>
          <Image
            source={slides[index].image}
            resizeMode="cover"
            style={styles.image}
            accessibilityLabel={slides[index].title}
          />
        </View>
        <Text
          style={[
            styles.title,
            { fontSize: Math.min(26, Math.max(21, width * 0.058)) },
          ]}
        >
          {slides[index].title}
        </Text>
        <Text style={styles.text}>{slides[index].text}</Text>
      </ScrollView>
      <View style={styles.footer}>
        <View
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={`Trang ${index + 1} trên ${slides.length}`}
          style={styles.dots}
        >
          {slides.map((_, i) => (
            <PageDot key={i} active={i === index} reduced={reduced} />
          ))}
        </View>
        <ActionButton
          title={lastPage ? 'Bắt đầu' : 'Tiếp tục'}
          onPress={() => {
            if (lastPage) onFinish();
            else setIndex(previous => Math.min(previous + 1, slides.length - 1));
          }}
          disabled={finishing}
        />
      </View>
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  top: { alignItems: 'flex-end', paddingHorizontal: 20, paddingTop: 10 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 6,
  },
  short: { justifyContent: 'flex-start' },
  image: { width: '100%', height: '100%', borderRadius: 30 },
  photo: { width: '100%', borderRadius: 30, overflow: 'hidden' },
  title: { ...ui.title, marginTop: 13, marginBottom: 6, lineHeight: 31 },
  text: { ...ui.meta, fontSize: 14, lineHeight: 21 },
  footer: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 25, gap: 14 },
  dots: { ...ui.row, gap: 8, justifyContent: 'center' },
  dot: { height: 8, borderRadius: 9, backgroundColor: colors.line },
  activeDot: { backgroundColor: colors.teal },
});
