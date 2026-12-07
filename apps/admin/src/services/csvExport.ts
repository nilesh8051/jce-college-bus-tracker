import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export async function exportCsvFile(
  filename: string,
  csvContent: string
): Promise<string> {
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
  const directory = FileSystem.cacheDirectory || FileSystem.documentDirectory;
  if (!directory) {
    throw new Error('Device storage directory unavailable for export.');
  }

  const fileUri = `${directory}${safeName}`;
  await FileSystem.writeAsStringAsync(fileUri, csvContent, {
    encoding: FileSystem.EncodingType.UTF8,
  });

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(fileUri, {
      mimeType: 'text/csv',
      dialogTitle: `Export ${safeName}`,
      UTI: 'public.comma-separated-values-text',
    });
  }

  return fileUri;
}
