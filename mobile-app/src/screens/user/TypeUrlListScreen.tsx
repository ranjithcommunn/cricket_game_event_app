import React from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text, ActivityIndicator } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList } from '../../navigation/types';
import { useUrlsQuery } from '../../api/urlsApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type Props = NativeStackScreenProps<HomeStackParamList, 'TypeUrlList'>;

const TypeUrlListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, label } = route.params;
  const { data: urls, isLoading } = useUrlsQuery();

  const filtered = (urls ?? []).filter((u) => u.type === type);

  if (isLoading) {
    return (
      <LinearGradient colors={gradients.background} style={styles.center}>
        <ActivityIndicator />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      <Text style={styles.heading}>{label} — Saved URLs</Text>

      {filtered.length === 0 ? (
        <Text style={styles.empty}>No URLs saved under this Type yet. Add one from the Add URL tab.</Text>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.urlCard}
              onPress={() => navigation.navigate('WebViewScreen', { type: item.type, url: item.url })}
            >
              <Text style={styles.urlText}>{item.url}</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, padding: spacing.lg },
  center: { flex: 1, justifyContent: 'center' },
  heading: { ...typography.title, fontSize: 17, marginBottom: spacing.lg },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: spacing.xxxl },
  listContent: { paddingBottom: spacing.xxl },
  urlCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    ...shadow.card,
  },
  urlText: { color: colors.textPrimary },
});

export default TypeUrlListScreen;
