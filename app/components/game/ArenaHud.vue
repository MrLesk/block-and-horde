<script setup lang="ts">
import { Activity, Cross, Shield, Skull, Timer, Zap } from 'lucide-vue-next'

import type { GameplaySnapshot, LocalFighter } from '~/game/runtime/contracts'
import {
  cooldownLabel,
  formatElapsedTicks,
  formatScore,
  percentage,
  selectedItem,
  supplyLabel,
  weaponIcon,
} from '~/game/runtime/hud'

const props = defineProps<{
  snapshot: GameplaySnapshot
  fighters: LocalFighter[]
}>()

const fighterCards = computed(() => props.fighters.map((fighter) => {
  const player = props.snapshot.players.find(candidate => candidate.playerId === fighter.playerId)
  if (!player) {
    throw new Error(`The snapshot is missing ${fighter.playerId}.`)
  }
  const item = selectedItem(props.snapshot, player)
  return {
    fighter,
    inventory: item.inventory,
    player,
    weaponName: item.definition.playerName,
    weaponIcon: weaponIcon(item.definition.id),
    supplies: supplyLabel(item.definition, item.inventory),
    cooldown: cooldownLabel(item.inventory),
    healthPercent: percentage(player.health, player.maximumHealth),
    revivePercent: player.revive
      ? percentage(player.revive.progressTicks, player.revive.requiredTicks)
      : 0,
  }
}))
</script>

<template>
  <section class="pointer-events-none fixed inset-0 z-20 text-[#f4f0df]" aria-label="Fight status">
    <header class="hud-global pointer-events-auto m-3 flex max-w-[calc(100%-1.5rem)] flex-wrap items-stretch gap-px border border-[#8d8064]/60 bg-[#080a08]/92 shadow-xl shadow-black/40 sm:m-4 sm:w-auto sm:max-w-none sm:flex-nowrap">
      <div class="hud-stat hud-stat-lead">
        <span>Wave</span>
        <strong>{{ snapshot.wave.number }}</strong>
        <small>{{ snapshot.wave.status }}</small>
      </div>
      <div class="hud-stat">
        <Zap :size="14" aria-hidden="true" />
        <span>Momentum</span>
        <strong>{{ snapshot.runProgress.momentumCredits }}</strong>
        <small>{{ snapshot.runProgress.chainCount }} chain</small>
      </div>
      <div class="hud-stat">
        <Skull :size="14" aria-hidden="true" />
        <span>Score</span>
        <strong>{{ formatScore(snapshot.score) }}</strong>
      </div>
      <div class="hud-stat">
        <Timer :size="14" aria-hidden="true" />
        <span>Time</span>
        <strong>{{ formatElapsedTicks(snapshot.survivalTimeTicks) }}</strong>
      </div>
      <div class="hud-pressure ml-auto hidden border-l border-[#8d8064]/30 px-4 py-2 text-right lg:block">
        <span class="block text-[0.6rem] font-black uppercase tracking-[0.16em] text-[#a89f89]">Pressure</span>
        <strong class="mt-1 block text-sm font-black uppercase tracking-[0.08em]">
          {{ snapshot.wave.activeEnemies }} active · {{ snapshot.wave.remainingToSpawn }} incoming
        </strong>
      </div>
    </header>

    <div class="fighter-strip pointer-events-auto absolute inset-x-3 bottom-3 flex gap-2 overflow-x-auto pb-1 sm:inset-x-4 sm:bottom-4">
      <article
        v-for="card in fighterCards"
        :key="card.fighter.playerId"
        :data-aim-x="card.player.aim.x"
        :data-aim-y="card.player.aim.y"
        :data-cooldown-ticks="card.inventory.cooldownTicksRemaining"
        :data-player-id="card.fighter.playerId"
        :data-position-x="card.player.position.x"
        :data-position-y="card.player.position.y"
        :data-selected-weapon="card.player.selectedWeaponId"
        class="fighter-card min-w-44 flex-1 basis-44 border bg-[#080a08]/92 shadow-lg shadow-black/40"
        :class="card.player.status === 'downed' ? 'border-[#ff6f65]' : 'border-[#8d8064]/55'"
        :aria-label="`Player ${card.fighter.playerNumber} status`"
      >
        <div class="flex items-center justify-between gap-2 border-b border-[#8d8064]/25 px-3 py-2">
          <strong class="truncate text-[0.68rem] font-black uppercase tracking-[0.13em]">
            Player {{ card.fighter.playerNumber }}
          </strong>
          <span
            class="text-[0.58rem] font-black uppercase tracking-[0.12em]"
            :class="card.player.status === 'downed' ? 'text-[#ff806f]' : 'text-[#9ccc82]'"
          >
            {{ card.player.status }}
          </span>
        </div>
        <div class="space-y-2 px-3 py-2.5">
          <div>
            <div class="mb-1 flex items-center justify-between text-[0.62rem] font-black uppercase tracking-[0.08em]">
              <span class="flex items-center gap-1"><Activity :size="12" /> Health</span>
              <span>{{ card.player.health }}/{{ card.player.maximumHealth }}</span>
            </div>
            <div class="h-1.5 bg-black/60" role="progressbar" :aria-label="`Player ${card.fighter.playerNumber} health`" :aria-valuenow="card.player.health" aria-valuemin="0" :aria-valuemax="card.player.maximumHealth">
              <div class="h-full bg-[#7fbd72]" :style="{ width: `${card.healthPercent}%` }" />
            </div>
          </div>
          <div v-if="card.player.status === 'downed'" class="text-[0.62rem] font-black uppercase tracking-[0.08em] text-[#ff9b72]">
            <div class="flex items-center justify-between">
              <span class="flex items-center gap-1"><Cross :size="12" /> Revive</span>
              <span>{{ Math.round(card.revivePercent) }}%</span>
            </div>
            <div class="mt-1 h-1.5 bg-black/60" role="progressbar" :aria-label="`Player ${card.fighter.playerNumber} revive progress`" :aria-valuenow="card.player.revive?.progressTicks ?? 0" aria-valuemin="0" :aria-valuemax="card.player.revive?.requiredTicks ?? 0">
              <div class="h-full bg-[#ff806f]" :style="{ width: `${card.revivePercent}%` }" />
            </div>
          </div>
          <div class="flex items-end justify-between gap-3">
            <img :src="card.weaponIcon" alt="" class="size-9 shrink-0 object-contain [image-rendering:auto]" aria-hidden="true">
            <div class="min-w-0">
              <span class="block truncate text-xs font-black uppercase tracking-[0.05em]">{{ card.weaponName }}</span>
              <span class="mt-0.5 block text-[0.62rem] font-bold text-[#b9c7a7]">{{ card.supplies }}</span>
            </div>
            <span class="flex shrink-0 items-center gap-1 text-[0.58rem] font-black uppercase tracking-[0.08em] text-[#a8bc96]">
              <Shield :size="11" /> {{ card.cooldown }}
            </span>
          </div>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.hud-stat {
  display: grid;
  min-width: 7.4rem;
  grid-template-columns: auto 1fr;
  align-items: center;
  column-gap: 0.4rem;
  padding: 0.5rem 0.75rem;
  border-right: 1px solid rgb(141 128 100 / 0.3);
}

.hud-stat span {
  grid-column: 2;
  font-size: 0.58rem;
  font-weight: 900;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  color: #a89f89;
}

.hud-stat strong {
  grid-column: 1 / -1;
  margin-top: 0.1rem;
  font-size: 1rem;
  line-height: 1;
}

.hud-stat small {
  grid-column: 1 / -1;
  margin-top: 0.2rem;
  font-size: 0.58rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #9fad91;
}

.hud-stat-lead {
  min-width: 6rem;
  border-left: 0.25rem solid #f65b4a;
}

.fighter-strip {
  scrollbar-color: #8d8064 transparent;
  scrollbar-width: thin;
}

@media (pointer: coarse) {
  .fighter-strip {
    bottom: 13.5rem;
  }
}

@media (max-width: 639px) {
  .hud-global {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .hud-stat {
    min-width: 0;
    padding: 0.45rem 0.4rem;
  }

  .hud-stat svg,
  .hud-stat small {
    display: none;
  }

  .hud-stat span {
    grid-column: 1 / -1;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .hud-stat strong {
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 0.82rem;
  }
}
</style>
