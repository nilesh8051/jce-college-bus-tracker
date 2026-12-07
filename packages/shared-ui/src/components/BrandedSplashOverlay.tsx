import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { JCE_ASSETS, JCE_COLORS } from '../theme';

interface BrandedSplashOverlayProps {
  subtitle?: string;
  onFinish: () => void;
}

export const BrandedSplashOverlay: React.FC<BrandedSplashOverlayProps> = ({
  subtitle = 'CONNECT • TRACK • ARRIVE',
  onFinish,
}) => {
  const screenWidth = Dimensions.get('window').width;
  const busWidth = Math.min(280, Math.max(175, screenWidth * 0.52));
  const trackWidth = Math.min(340, screenWidth * 0.78);

  const busX = useRef(new Animated.Value(-busWidth - 40)).current;
  const progress = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const logoScale = useRef(new Animated.Value(0.95)).current;
  const dismissedRef = useRef(false);

  const dismiss = () => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    Animated.timing(fade, {
      toValue: 0,
      duration: 300,
      useNativeDriver: true,
    }).start(() => onFinish());

    // Hard fallback in case OS disables animations ("Animator duration scale = 0")
    setTimeout(onFinish, 350);
  };

  useEffect(() => {
    const anim = Animated.parallel([
      Animated.timing(logoScale, {
        toValue: 1,
        duration: 600,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(busX, {
        toValue: screenWidth + 40,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
      Animated.timing(progress, {
        toValue: 1,
        duration: 2400,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);

    anim.start(({ finished }) => {
      if (finished) {
        setTimeout(dismiss, 180);
      }
    });

    // Guaranteed dismissal even if animations are paused/cancelled on device
    const fallbackTimer = setTimeout(dismiss, 2700);
    return () => {
      clearTimeout(fallbackTimer);
      anim.stop();
    };
  }, []);

  const progressTranslateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-trackWidth, 0],
  });

  return (
    <Animated.View style={[styles.overlay, { opacity: fade }]}>
      <TouchableOpacity activeOpacity={1} onPress={dismiss} style={styles.touchArea}>
        <View style={styles.topSpacer} />

        <Animated.View
          style={[styles.logoBox, { transform: [{ scale: logoScale }] }]}
        >
          <Image
            source={JCE_ASSETS.brandLogo}
            style={styles.brandLogo}
            resizeMode="contain"
          />
        </Animated.View>

        <View style={styles.lowerSection}>
          <View style={[styles.stage, { height: busWidth / 3 + 18 }]}>
            <Animated.View
              style={[styles.busRunner, { transform: [{ translateX: busX }] }]}
            >
              <Image
                source={JCE_ASSETS.collegeBus}
                style={{ width: busWidth, height: busWidth / 3 }}
                resizeMode="contain"
              />
            </Animated.View>
            <View style={styles.roadLine} />
          </View>

          <View style={[styles.progressTrack, { width: trackWidth }]}>
            <Animated.View
              style={[
                styles.progressFill,
                {
                  width: trackWidth,
                  transform: [{ translateX: progressTranslateX }],
                },
              ]}
            />
          </View>
          <Text style={styles.loadingText}>LOADING...</Text>
        </View>

        <Text style={styles.tagline}>{subtitle}</Text>
      </TouchableOpacity>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: JCE_COLORS.white,
    zIndex: 9999,
  },
  touchArea: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
  },
  topSpacer: {
    height: 12,
  },
  logoBox: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxHeight: 220,
  },
  brandLogo: {
    width: 260,
    height: 180,
  },
  lowerSection: {
    width: '100%',
    alignItems: 'center',
    gap: 12,
  },
  stage: {
    width: '100%',
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  busRunner: {
    position: 'absolute',
    bottom: 2,
    left: 0,
  },
  roadLine: {
    height: 2,
    width: '100%',
    backgroundColor: JCE_COLORS.borderStrong,
  },
  progressTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: 'rgba(11, 21, 45, 0.1)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: JCE_COLORS.goldBright,
  },
  loadingText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.2,
    color: JCE_COLORS.textMuted,
  },
  tagline: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 2.6,
    color: JCE_COLORS.navy,
  },
});
