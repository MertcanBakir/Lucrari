import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  screenWrapper: {
    flex: 1,
  },
  headerGraphic: {
    height: 220,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
    bottom: 0,
  },
  headerLogoImage: {
    width: '75%',
    height: 160,
    opacity: 0.95,
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  appTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 13,
    marginTop: 2,
    fontWeight: '500',
  },
  appleSyncSection: {
    marginBottom: 6,
  },
  appleExportTriggerButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  appleButtonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  appleLogoIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: '#007AFF',
  },
  appleButtonTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  appleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
  },
  appleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  exportModeGroup: {
    gap: 10,
  },
  selectionBannerCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  selectionBannerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bannerTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  bannerAppleIcon: {
    fontSize: 16,
    fontWeight: '700',
    color: '#007AFF',
  },
  selectionBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  closeExportButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectionBannerSubtitle: {
    fontSize: 12,
    lineHeight: 16,
  },
  selectionActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  selectPillButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
    borderWidth: 1,
  },
  selectPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  exportSummaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  summaryTextGroup: {
    flex: 1,
    gap: 2,
  },
  summaryCountTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  summarySubCount: {
    fontSize: 11,
  },
  exportExecuteButton: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 120,
  },
  exportExecuteButtonText: {
    fontSize: 12,
    fontWeight: '800',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 4,
    gap: 8,
  },
  errorBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  errorBannerText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  retryButton: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  retryButtonText: {
    fontSize: 11,
    fontWeight: '700',
  },
  staleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 4,
    gap: 8,
  },
  staleBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  staleBannerText: {
    fontSize: 12,
    fontWeight: '600',
    flex: 1,
  },
  staleRefreshButton: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  staleRefreshText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
