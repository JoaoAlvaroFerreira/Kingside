import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert, TextInput, Platform, Switch } from 'react-native';
import { useStore } from '@store';
import { RepertoireColor, OpeningType, Repertoire, isRepertoireActive } from '@types';
import * as FileSystem from 'expo-file-system/legacy';
import { saveToFolder } from '@services/backup/saveToFolder';
import { repertoireToPgn } from '@services/pgn/exportPgn';
import { getChapterStats, formatLastStudied } from '@utils/chapterUtils';
import { Icon } from '@components/Icon';
import { createStyles, useColors } from '@/theme';

interface RepertoireScreenProps {
  navigation: any;
}

const CHAPTER_PAGE_SIZE = 50;

export default function RepertoireScreen({ navigation }: RepertoireScreenProps) {
  const styles = useStyles();
  const colors = useColors();
  const repertoires = useStore(s => s.repertoires);
  const updateRepertoireMetadata = useStore(s => s.updateRepertoireMetadata);
  const deleteRepertoire = useStore(s => s.deleteRepertoire);
  const [selectedColor, setSelectedColor] = useState<RepertoireColor>('white');
  const [selectedType, setSelectedType] = useState<OpeningType | null>(null);
  const [expandedRepertoire, setExpandedRepertoire] = useState<string | null>(null);
  const [editingRepertoire, setEditingRepertoire] = useState<string | null>(null);
  const [editedName, setEditedName] = useState('');
  const [exporting, setExporting] = useState<string | null>(null);
  const [editingChapter, setEditingChapter] = useState<string | null>(null);
  const [editedChapterName, setEditedChapterName] = useState('');
  // Chapters render in pages: each row walks its move tree for stats, so a
  // 1200-chapter repertoire is unusable if we lay all of them out at once.
  const [visibleChapters, setVisibleChapters] = useState(CHAPTER_PAGE_SIZE);

  useEffect(() => {
    console.log('RepertoireScreen: Repertoires count:', repertoires.length);
    if (repertoires.length > 0) {
      console.log('RepertoireScreen: First repertoire:', repertoires[0].name);
    }
  }, [repertoires]);

  const handleImportRepertoire = () => {
    navigation.navigate('ImportPGN', { target: 'repertoire' });
  };

  const handleOpenChapter = (repertoireId: string, chapterId: string) => {
    navigation.navigate('RepertoireStudy', {
      repertoireId,
      chapterId,
    });
  };

  const handleStartEdit = (repertoire: Repertoire) => {
    setEditingRepertoire(repertoire.id);
    setEditedName(repertoire.name);
  };

  const handleSaveEdit = async (repertoire: Repertoire) => {
    if (!editedName.trim()) {
      if (Platform.OS === 'web') {
        window.alert('Repertoire name cannot be empty');
      } else {
        Alert.alert('Error', 'Repertoire name cannot be empty');
      }
      return;
    }

    const updated = {
      ...repertoire,
      name: editedName.trim(),
      updatedAt: new Date(),
    };

    await updateRepertoireMetadata(updated);
    setEditingRepertoire(null);
    setEditedName('');
  };

  const handleToggleActive = (repertoire: Repertoire) =>
    updateRepertoireMetadata({
      ...repertoire,
      inactive: isRepertoireActive(repertoire) ? true : undefined,
    });

  const handleCancelEdit = () => {
    setEditingRepertoire(null);
    setEditedName('');
  };

  const handleExport = async (repertoire: Repertoire) => {
    if (Platform.OS === 'ios') {
      Alert.alert('Export', 'Exporting is not available on iOS yet.');
      return;
    }
    const fileName = `${repertoire.name.replace(/[\\/:*?"<>|]/g, '_')}.pgn`;
    setExporting(repertoire.id);
    try {
      const saved = await saveToFolder(
        fileName, () => repertoireToPgn(repertoire), FileSystem.EncodingType.UTF8
      );
      if (saved) Alert.alert('Repertoire Exported', `Saved ${fileName}.`);
    } catch (error: any) {
      console.error('RepertoireScreen: Export failed:', error);
      Alert.alert('Export Failed', error?.message || String(error));
    } finally {
      setExporting(null);
    }
  };

  const handleDeleteRepertoire = (repertoire: Repertoire) => {
    console.log('RepertoireScreen: Starting delete for:', repertoire.name, repertoire.id);

    // Use window.confirm for web, Alert.alert for native
    if (Platform.OS === 'web') {
      const confirmed = window.confirm(
        `Are you sure you want to delete "${repertoire.name}"? This will also delete all associated review cards.`
      );

      if (!confirmed) {
        console.log('RepertoireScreen: Delete cancelled');
        return;
      }

      console.log('RepertoireScreen: Delete confirmed');
      console.log('RepertoireScreen: Executing delete for:', repertoire.id);

      deleteRepertoire(repertoire.id)
        .then(() => {
          console.log('RepertoireScreen: Delete successful');
        })
        .catch((error) => {
          console.error('RepertoireScreen: Delete failed:', error);
          window.alert('Failed to delete repertoire');
        });
    } else {
      Alert.alert(
        'Delete Repertoire',
        `Are you sure you want to delete "${repertoire.name}"? This will also delete all associated review cards.`,
        [
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => {
              console.log('RepertoireScreen: Delete cancelled');
            }
          },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              console.log('RepertoireScreen: Delete confirmed');
              console.log('RepertoireScreen: Executing delete for:', repertoire.id);

              deleteRepertoire(repertoire.id)
                .then(() => {
                  console.log('RepertoireScreen: Delete successful');
                })
                .catch((error) => {
                  console.error('RepertoireScreen: Delete failed:', error);
                  Alert.alert('Error', 'Failed to delete repertoire');
                });
            }
          },
        ]
      );
    }
  };

  const handleStartEditChapter = (repertoireId: string, chapterId: string, currentName: string) => {
    setEditingChapter(chapterId);
    setEditedChapterName(currentName);
  };

  const handleSaveEditChapter = async (repertoireId: string, chapterId: string) => {
    if (!editedChapterName.trim()) {
      if (Platform.OS === 'web') {
        window.alert('Chapter name cannot be empty');
      } else {
        Alert.alert('Error', 'Chapter name cannot be empty');
      }
      return;
    }

    const repertoire = repertoires.find(r => r.id === repertoireId);
    if (!repertoire) return;

    const updatedChapters = repertoire.chapters.map(ch =>
      ch.id === chapterId
        ? { ...ch, name: editedChapterName.trim() }
        : ch
    );

    const updatedRepertoire = {
      ...repertoire,
      chapters: updatedChapters,
      updatedAt: new Date(),
    };

    await updateRepertoireMetadata(updatedRepertoire);
    setEditingChapter(null);
    setEditedChapterName('');
  };

  const handleCancelEditChapter = () => {
    setEditingChapter(null);
    setEditedChapterName('');
  };

  const filteredRepertoires = useMemo(() => {
    let filtered = repertoires.filter(r => r.color === selectedColor);
    if (selectedType) {
      filtered = filtered.filter(r => r.openingType === selectedType);
    }
    return filtered;
  }, [repertoires, selectedColor, selectedType]);

  const renderColorSelector = () => (
    <View style={styles.colorSelector}>
      <TouchableOpacity
        style={[styles.colorBtn, selectedColor === 'white' && styles.selected]}
        onPress={() => setSelectedColor('white')}
        activeOpacity={0.7}
      >
        <Text style={[styles.colorBtnText, selectedColor === 'white' && styles.selectedText]}>
          White Repertoire
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.colorBtn, selectedColor === 'black' && styles.selected]}
        onPress={() => setSelectedColor('black')}
        activeOpacity={0.7}
      >
        <Text style={[styles.colorBtnText, selectedColor === 'black' && styles.selectedText]}>
          Black Repertoire
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderOpeningTypeSelector = () => (
    <View style={styles.typeSelector}>
      <TouchableOpacity
        style={[styles.typeBtn, selectedType === null && styles.typeSelected]}
        onPress={() => setSelectedType(null)}
        activeOpacity={0.7}
      >
        <Text style={[styles.typeBtnText, selectedType === null && styles.typeSelectedText]}>
          All
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.typeBtn, selectedType === 'e4' && styles.typeSelected]}
        onPress={() => setSelectedType('e4')}
        activeOpacity={0.7}
      >
        <Text style={[styles.typeBtnText, selectedType === 'e4' && styles.typeSelectedText]}>
          1. e4
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.typeBtn, selectedType === 'd4' && styles.typeSelected]}
        onPress={() => setSelectedType('d4')}
        activeOpacity={0.7}
      >
        <Text style={[styles.typeBtnText, selectedType === 'd4' && styles.typeSelectedText]}>
          1. d4
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={[styles.typeBtn, selectedType === 'irregular' && styles.typeSelected]}
        onPress={() => setSelectedType('irregular')}
        activeOpacity={0.7}
      >
        <Text style={[styles.typeBtnText, selectedType === 'irregular' && styles.typeSelectedText]}>
          Other
        </Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Repertoires</Text>
        <TouchableOpacity style={styles.importButton} onPress={handleImportRepertoire}>
          <Text style={styles.importButtonText}>+ Import Repertoire</Text>
        </TouchableOpacity>
      </View>

      {repertoires.length === 0 ? (
        <View style={styles.emptyState}>
          <Text style={styles.emptyTitle}>No Repertoires Yet</Text>
          <Text style={styles.emptySubtitle}>
            Import a PGN file to get started with your opening repertoire
          </Text>
          <TouchableOpacity style={styles.emptyButton} onPress={handleImportRepertoire}>
            <Text style={styles.emptyButtonText}>Import Your First Repertoire</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView>
          {renderColorSelector()}
          {renderOpeningTypeSelector()}

          <View style={styles.listContent}>
            {filteredRepertoires.length === 0 ? (
              <Text style={styles.noResults}>
                No repertoires found for this filter
              </Text>
            ) : (
              filteredRepertoires.map((repertoire) => (
                <View
                  key={repertoire.id}
                  style={[styles.repertoireCard, !isRepertoireActive(repertoire) && styles.inactiveCard]}
                >
                  <View style={styles.cardHeader}>
                    <TouchableOpacity
                      style={styles.cardHeaderMain}
                      onPress={() => {
                        setVisibleChapters(CHAPTER_PAGE_SIZE);
                        setExpandedRepertoire(
                          expandedRepertoire === repertoire.id ? null : repertoire.id
                        );
                      }}
                      activeOpacity={0.7}
                    >
                      <View style={styles.cardTitleRow}>
                        {editingRepertoire === repertoire.id ? (
                          <TextInput
                            style={styles.editInput}
                            value={editedName}
                            onChangeText={setEditedName}
                            autoFocus
                            onSubmitEditing={() => handleSaveEdit(repertoire)}
                          />
                        ) : (
                          <Text style={styles.repertoireName}>{repertoire.name}</Text>
                        )}
                        <Icon name={expandedRepertoire === repertoire.id ? 'down' : 'next'} color={colors.textMuted} />
                      </View>
                      <Text style={styles.repertoireInfo}>
                        {repertoire.eco} • {repertoire.chapters.length} chapter{repertoire.chapters.length !== 1 ? 's' : ''}
                        {!isRepertoireActive(repertoire) && ' • inactive'}
                      </Text>
                    </TouchableOpacity>

                    {editingRepertoire === repertoire.id ? (
                      <View style={styles.editActions}>
                        <TouchableOpacity
                          style={styles.saveButton}
                          onPress={() => handleSaveEdit(repertoire)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.saveButtonText}>Save</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.cancelButton}
                          onPress={handleCancelEdit}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.cancelButtonText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <View style={styles.cardActions}>
                        <View style={styles.activeToggle}>
                          <Text style={styles.activeToggleLabel}>Active</Text>
                          <Switch
                            value={isRepertoireActive(repertoire)}
                            onValueChange={() => handleToggleActive(repertoire)}
                            trackColor={{ false: colors.control, true: colors.accent }}
                            thumbColor={colors.onFill}
                          />
                        </View>
                        <TouchableOpacity
                          style={styles.editButton}
                          onPress={() => handleStartEdit(repertoire)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.editButtonText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.deleteButton}
                          onPress={() => handleDeleteRepertoire(repertoire)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.deleteButtonText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>

                  {expandedRepertoire === repertoire.id && (
                    <View style={styles.chaptersContainer}>
                      <TouchableOpacity
                        style={styles.exportButton}
                        onPress={() => handleExport(repertoire)}
                        disabled={exporting !== null}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.showMoreText}>
                          {exporting === repertoire.id ? 'Exporting…' : 'Export as PGN'}
                        </Text>
                      </TouchableOpacity>
                      {repertoire.chapters.slice(0, visibleChapters).map((chapter) => (
                        <View key={chapter.id} style={styles.chapterItem}>
                          {editingChapter === chapter.id ? (
                            <View style={styles.chapterEditContainer}>
                              <TextInput
                                style={styles.chapterEditInput}
                                value={editedChapterName}
                                onChangeText={setEditedChapterName}
                                autoFocus
                                onSubmitEditing={() => handleSaveEditChapter(repertoire.id, chapter.id)}
                              />
                              <View style={styles.chapterEditActions}>
                                <TouchableOpacity
                                  style={styles.chapterSaveButton}
                                  onPress={() => handleSaveEditChapter(repertoire.id, chapter.id)}
                                  activeOpacity={0.7}
                                >
                                  <Text style={styles.chapterSaveButtonText}>Save</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                  style={styles.chapterCancelButton}
                                  onPress={handleCancelEditChapter}
                                  activeOpacity={0.7}
                                >
                                  <Text style={styles.chapterCancelButtonText}>Cancel</Text>
                                </TouchableOpacity>
                              </View>
                            </View>
                          ) : (
                            <>
                              <TouchableOpacity
                                style={styles.chapterMainContent}
                                onPress={() => handleOpenChapter(repertoire.id, chapter.id)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.chapterName} numberOfLines={2}>{chapter.name}</Text>
                                <Text style={styles.chapterMeta}>
                                  {(() => {
                                    const stats = getChapterStats(chapter.moveTree);
                                    const parts = [`${stats.lines} line${stats.lines !== 1 ? 's' : ''}`, `depth ${stats.depth}`];
                                    if (chapter.lastStudiedAt) parts.push(`studied ${formatLastStudied(chapter.lastStudiedAt)}`);
                                    return parts.join(' · ');
                                  })()}
                                </Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.chapterEditButton}
                                onPress={() => handleStartEditChapter(repertoire.id, chapter.id, chapter.name)}
                                activeOpacity={0.7}
                              >
                                <Text style={styles.chapterEditButtonText}>Edit</Text>
                              </TouchableOpacity>
                            </>
                          )}
                        </View>
                      ))}

                      {repertoire.chapters.length > visibleChapters && (
                        <TouchableOpacity
                          style={styles.showMoreButton}
                          onPress={() => setVisibleChapters(n => n + CHAPTER_PAGE_SIZE)}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.showMoreText}>
                            Show more ({repertoire.chapters.length - visibleChapters} left)
                          </Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              ))
            )}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = createStyles(colors => ({
  inactiveCard: {
    opacity: 0.55,
  },
  activeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  activeToggleLabel: {
    color: colors.textSecondary,
    fontSize: 12,
  },
  showMoreButton: {
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 10,
    marginTop: 4,
  },
  exportButton: {
    paddingVertical: 10,
    alignItems: 'flex-end',
  },
  showMoreText: {
    color: colors.accentText,
    fontSize: 13,
    fontWeight: '600',
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    padding: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.text,
  },
  importButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  importButtonText: {
    color: colors.onAccent,
    fontSize: 12,
    fontWeight: '600',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.text,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
    marginBottom: 10,
  },
  emptyButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
  emptyButtonText: {
    color: colors.onAccent,
    fontSize: 13,
    fontWeight: '600',
  },
  colorSelector: {
    flexDirection: 'row',
    padding: 10,
    gap: 8,
  },
  colorBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
  },
  selected: {
    backgroundColor: colors.accent,
  },
  colorBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  selectedText: {
    color: colors.onAccent,
  },
  typeSelector: {
    flexDirection: 'row',
    paddingHorizontal: 10,
    paddingBottom: 10,
    gap: 6,
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
  },
  typeSelected: {
    backgroundColor: colors.control,
  },
  typeBtnText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  typeSelectedText: {
    color: colors.text,
  },
  listContent: {
    padding: 10,
  },
  noResults: {
    color: colors.textMuted,
    fontSize: 12,
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 12,
  },
  repertoireCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    marginBottom: 8,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: 10,
  },
  cardHeaderMain: {
    flex: 1,
  },
  cardTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  editInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 3,
    marginRight: 6,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  editActions: {
    flexDirection: 'row',
    gap: 8,
    marginLeft: 12,
  },
  editButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  editButtonText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '600',
  },
  deleteButton: {
    backgroundColor: colors.dangerTint,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  deleteButtonText: {
    color: colors.dangerText,
    fontSize: 10,
    fontWeight: '600',
  },
  saveButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  saveButtonText: {
    color: colors.onAccent,
    fontSize: 10,
    fontWeight: '600',
  },
  cancelButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  cancelButtonText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '600',
  },
  repertoireName: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.text,
    flex: 1,
  },
  expandIcon: {
    color: colors.textMuted,
    fontSize: 12,
    marginLeft: 6,
  },
  repertoireInfo: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  chaptersContainer: {
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chapterItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: colors.surfaceRaised,
    marginBottom: 6,
  },
  chapterMainContent: {
    flex: 1,
  },
  chapterName: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.text,
    marginBottom: 2,
  },
  chapterMeta: {
    fontSize: 10,
    color: colors.textMuted,
  },
  chapterEditButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 6,
  },
  chapterEditButtonText: {
    color: colors.text,
    fontSize: 9,
    fontWeight: '600',
  },
  chapterEditContainer: {
    flex: 1,
  },
  chapterEditInput: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 4,
    marginBottom: 6,
  },
  chapterEditActions: {
    flexDirection: 'row',
    gap: 8,
  },
  chapterSaveButton: {
    backgroundColor: colors.accent,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flex: 1,
    alignItems: 'center',
  },
  chapterSaveButtonText: {
    color: colors.onAccent,
    fontSize: 10,
    fontWeight: '600',
  },
  chapterCancelButton: {
    backgroundColor: colors.control,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    flex: 1,
    alignItems: 'center',
  },
  chapterCancelButtonText: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '600',
  },
}));
