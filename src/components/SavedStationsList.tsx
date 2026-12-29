import React from 'react';
import {Reorder, useDragControls} from 'motion/react';
import {ArrowDown, ArrowUp, GripVertical} from 'lucide-react';
import {FuelGradeKey, GasStation, NationalBenchmarks} from '../types/gas';
import {StationCard} from './StationCard';

interface SavedStationsListProps {
  stations: GasStation[];
  selectedGrade: FuelGradeKey;
  selectedStationId: string | null;
  cheapestStationId: string | null;
  isRefreshingPrices?: boolean;
  benchmarks: NationalBenchmarks | null;
  onSelect: (station: GasStation) => void;
  onToggleSave: (station: GasStation) => void;
  onReorder: (nextStations: GasStation[]) => void;
}

interface SortableSavedStationItemProps {
  station: GasStation;
  index: number;
  total: number;
  selectedGrade: FuelGradeKey;
  isSelected: boolean;
  isCheapest: boolean;
  isPriceRefreshing: boolean;
  benchmarks: NationalBenchmarks | null;
  onSelect: (station: GasStation) => void;
  onToggleSave: (station: GasStation) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
}

const SortableSavedStationItem: React.FC<SortableSavedStationItemProps> = ({
  station,
  index,
  total,
  selectedGrade,
  isSelected,
  isCheapest,
  isPriceRefreshing,
  benchmarks,
  onSelect,
  onToggleSave,
  onMove,
}) => {
  const dragControls = useDragControls();
  const canMoveUp = index > 0;
  const canMoveDown = index < total - 1;

  const reorderBar =
    total > 1 ? (
      <div
        onClick={(e) => e.stopPropagation()}
        className="-mx-4 -mt-4 mb-3 px-3.5 py-2 rounded-t-2xl border-b border-slate-100 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 flex items-center justify-between gap-2"
      >
        <div
          role="button"
          tabIndex={0}
          aria-label={`Drag to reorder ${station.name}`}
          onPointerDown={(e) => {
            e.preventDefault();
            dragControls.start(e);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && canMoveUp) {
              e.preventDefault();
              onMove(index, index - 1);
            } else if (e.key === 'ArrowDown' && canMoveDown) {
              e.preventDefault();
              onMove(index, index + 1);
            }
          }}
          className="inline-flex items-center gap-2 min-h-[36px] px-1.5 -ml-1.5 rounded-lg text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <GripVertical className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="font-price text-slate-700 dark:text-slate-200">
            #{index + 1}
          </span>
          <span className="hidden sm:inline font-normal text-slate-400 dark:text-slate-500">
            Drag to reorder
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!canMoveUp}
            onClick={() => onMove(index, index - 1)}
            aria-label={`Move ${station.name} up`}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canMoveDown}
            onClick={() => onMove(index, index + 1)}
            aria-label={`Move ${station.name} down`}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    ) : undefined;

  return (
    <Reorder.Item
      value={station}
      dragListener={false}
      dragControls={dragControls}
      whileDrag={{
        scale: 1.015,
        boxShadow: '0 16px 32px -8px rgba(15, 23, 42, 0.22)',
        zIndex: 30,
      }}
      transition={{type: 'spring', stiffness: 450, damping: 35}}
      className="relative rounded-2xl list-none"
    >
      <StationCard
        station={station}
        selectedGrade={selectedGrade}
        isSelected={isSelected}
        isCheapest={isCheapest}
        isSaved={true}
        isPriceRefreshing={isPriceRefreshing}
        benchmarks={benchmarks}
        reorderBar={reorderBar}
        onSelect={onSelect}
        onToggleSave={onToggleSave}
      />
    </Reorder.Item>
  );
};

export const SavedStationsList: React.FC<SavedStationsListProps> = ({
  stations,
  selectedGrade,
  selectedStationId,
  cheapestStationId,
  isRefreshingPrices = false,
  benchmarks,
  onSelect,
  onToggleSave,
  onReorder,
}) => {
  const handleMove = (fromIndex: number, toIndex: number) => {
    if (toIndex < 0 || toIndex >= stations.length) return;
    const next = [...stations];
    const [moved] = next.splice(fromIndex, 1);
    if (!moved) return;
    next.splice(toIndex, 0, moved);
    onReorder(next);
  };

  return (
    <Reorder.Group
      axis="y"
      values={stations}
      onReorder={onReorder}
      className="flex flex-col gap-3 max-w-3xl"
    >
      {stations.map((station, index) => (
        <SortableSavedStationItem
          key={station.id}
          station={station}
          index={index}
          total={stations.length}
          selectedGrade={selectedGrade}
          isSelected={station.id === selectedStationId}
          isCheapest={station.id === cheapestStationId}
          isPriceRefreshing={isRefreshingPrices}
          benchmarks={benchmarks}
          onSelect={onSelect}
          onToggleSave={onToggleSave}
          onMove={handleMove}
        />
      ))}
    </Reorder.Group>
  );
};
