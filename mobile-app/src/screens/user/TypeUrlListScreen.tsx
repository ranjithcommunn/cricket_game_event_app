import React from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity } from 'react-native';
import { Text, ActivityIndicator, Button } from 'react-native-paper';
import { LinearGradient } from 'expo-linear-gradient';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { HomeStackParamList, UserTabParamList } from '../../navigation/types';
import { useUrlsQuery } from '../../api/urlsApi';
import { colors, gradients, radius, spacing, typography, shadow } from '../../theme/tokens';

type Props = NativeStackScreenProps<HomeStackParamList, 'TypeUrlList'>;

const TypeUrlListScreen: React.FC<Props> = ({ route, navigation }) => {
  const { type, label } = route.params;
  const { data: urls, isLoading } = useUrlsQuery();

  const filtered = (urls ?? []).filter((u) => u.type === type);

  // Jump straight to Add URL with this Type already selected. Add URL is a
  // sibling tab rather than a screen in this stack, so it is reached through
  // the parent navigator.
  const addUrlForThisType = () =>
    navigation
      .getParent<BottomTabNavigationProp<UserTabParamList>>()
      ?.navigate('AddUrlTab', { type });

  if (isLoading) {
    return (
      <LinearGradient colors={gradients.background} style={styles.center}>
        <ActivityIndicator />
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={gradients.background} style={styles.container}>
      {filtered.length === 0 ? (
        /*
         * Centred in the available space rather than stacked from the top.
         *
         * The list branch below already works around the translucent iOS
         * header with contentInsetAdjustmentBehavior, but this branch is not
         * a scroll view and got no inset, so the text rendered underneath the
         * header and was half cut off. Centring sidesteps the inset entirely
         * and reads better for an empty state. The nav header already names
         * the Type, so the heading would only repeat it here.
         */
        <View style={styles.emptyWrap}>
          <Text style={styles.empty}>No URLs saved under this Type yet.</Text>
          <Button mode="contained" onPress={addUrlForThisType} style={styles.addButton} icon="link-plus">
            Add a {label} URL
          </Button>
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item._id}
          /*
           * The heading belongs to the list rather than sitting beside it.
           *
           * iOS native-stack headers are translucent and scroll content passes
           * underneath, so a sibling heading was hidden behind the header
           * permanently and the first row was clipped by it. As the list's own
           * header it receives the same content inset as every row.
           */
          ListHeaderComponent={<Text style={styles.heading}>{label} — Saved URLs</Text>}
          // Let iOS inset the content below the translucent header instead of
          // guessing a height that would be wrong on other devices.
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.listContent}
          // Adding another URL for this Type should not mean leaving the
          // screen and picking the Type again.
          ListFooterComponent={
            <Button mode="outlined" onPress={addUrlForThisType} style={styles.addButton} icon="link-plus">
              Add another {label} URL
            </Button>
          }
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
  container: { flex: 1, paddingHorizontal: spacing.lg },
  center: { flex: 1, justifyContent: 'center' },
  heading: { ...typography.title, fontSize: 17, marginBottom: spacing.lg },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: spacing.xxxl },
  empty: { ...typography.body, color: colors.textSecondary, textAlign: 'center' },
  addButton: { marginTop: spacing.lg, alignSelf: 'center' },
  listContent: { paddingBottom: spacing.xxl, paddingTop: spacing.lg },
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
