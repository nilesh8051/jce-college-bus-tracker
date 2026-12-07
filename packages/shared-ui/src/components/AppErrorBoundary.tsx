import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { JCE_COLORS, JCE_RADII, JCE_SPACING } from '../theme';

interface State {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode; appName?: string },
  State
> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.root}>
          <View style={styles.card}>
            <Text style={styles.title}>
              {this.props.appName || 'JCE Bus Tracker'} Encountered an Error
            </Text>
            <Text style={styles.msg}>{this.state.message}</Text>
            <TouchableOpacity
              style={styles.btn}
              onPress={() => this.setState({ hasError: false, message: '' })}
            >
              <Text style={styles.btnText}>Try Again</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: JCE_COLORS.navyDeep,
    justifyContent: 'center',
    padding: JCE_SPACING.lg,
  },
  card: {
    backgroundColor: JCE_COLORS.white,
    borderRadius: JCE_RADII.xl,
    padding: JCE_SPACING.xl,
    gap: 12,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: JCE_COLORS.dangerText,
  },
  msg: {
    fontSize: 13,
    color: JCE_COLORS.textSecondary,
    lineHeight: 19,
  },
  btn: {
    backgroundColor: JCE_COLORS.navy,
    paddingVertical: 12,
    borderRadius: JCE_RADII.md,
    alignItems: 'center',
  },
  btnText: {
    color: JCE_COLORS.white,
    fontSize: 14,
    fontWeight: '800',
  },
});
