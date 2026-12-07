import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { BusFreshnessStatus } from '@jce/common-services';
import { JCE_COLORS, JCE_RADII } from '../theme';

interface StatusChipProps {
  status: BusFreshnessStatus;
  compact?: boolean;
}

export const StatusChip: React.FC<StatusChipProps> = ({ status, compact = false }) => {
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (status !== 'live') {
      pulse.setValue(1);
      return;
    }
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
        }),
      ])
    );
    anim.start();
    return () => anim.stop();
  }, [status, pulse]);

  const config =
    status === 'live'
      ? {
          bg: JCE_COLORS.liveBg,
          border: JCE_COLORS.liveBorder,
          text: JCE_COLORS.liveText,
          dot: JCE_COLORS.live,
          label: 'LIVE',
        }
      : status === 'stale'
      ? {
          bg: JCE_COLORS.staleBg,
          border: JCE_COLORS.staleBorder,
          text: JCE_COLORS.staleText,
          dot: JCE_COLORS.stale,
          label: 'DELAYED',
        }
      : {
          bg: JCE_COLORS.offlineBg,
          border: JCE_COLORS.offlineBorder,
          text: JCE_COLORS.offlineText,
          dot: JCE_COLORS.offline,
          label: 'OFFLINE',
        };

  return (
    <View
      style={[
        styles.chip,
        compact && styles.chipCompact,
        { backgroundColor: config.bg, borderColor: config.border },
      ]}
    >
      <Animated.View
        style={[
          styles.dot,
          {
            backgroundColor: config.dot,
            opacity: status === 'live' ? pulse : 1,
          },
        ]}
      />
      <Text style={[styles.label, compact && styles.labelCompact, { color: config.text }]}>
        {config.label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: JCE_RADII.full,
    borderWidth: 1,
  },
  chipCompact: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  label: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  labelCompact: {
    fontSize: 10,
  },
});
