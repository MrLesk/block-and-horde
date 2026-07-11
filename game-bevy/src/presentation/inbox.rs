use std::collections::{BTreeMap, VecDeque};

use crate::simulation::{EventId, GameplayEvent, GameplaySnapshot, MatchId, StepOutput};

pub const MAX_PENDING_MATCH_TRANSITIONS: usize = 8;
pub const MAX_PENDING_COSMETIC_EVENTS: usize = 256;

#[derive(Default)]
pub struct PresentationInbox {
    pending: VecDeque<PendingMatch>,
    detached_events: BTreeMap<EventId, GameplayEvent>,
}

struct PendingMatch {
    match_id: MatchId,
    snapshot: GameplaySnapshot,
    events: BTreeMap<EventId, GameplayEvent>,
}

impl PresentationInbox {
    /// Newer snapshots for the active pending match replace older ones. The
    /// oldest pending match transition and oldest cosmetic event are discarded
    /// first at their respective limits; authoritative state is never changed.
    pub fn push(&mut self, output: StepOutput) {
        for snapshot in output.publications {
            let coalesces = self
                .pending
                .back()
                .is_some_and(|pending| pending.match_id == snapshot.match_id);
            if coalesces {
                let pending = self.pending.back_mut().expect("back exists");
                if snapshot.snapshot_sequence > pending.snapshot.snapshot_sequence {
                    pending.snapshot = snapshot;
                }
            } else {
                self.pending.push_back(PendingMatch {
                    match_id: snapshot.match_id.clone(),
                    snapshot,
                    events: BTreeMap::new(),
                });
                while self.pending.len() > MAX_PENDING_MATCH_TRANSITIONS {
                    self.pending.pop_front();
                }
            }
        }

        if let Some(pending) = self.pending.back_mut() {
            for event in output.events {
                pending.events.insert(event.event_id, event);
            }
            while pending.events.len() > MAX_PENDING_COSMETIC_EVENTS {
                let Some(oldest) = pending.events.keys().next().copied() else {
                    break;
                };
                pending.events.remove(&oldest);
            }
        } else {
            for event in output.events {
                self.detached_events.insert(event.event_id, event);
            }
            while self.detached_events.len() > MAX_PENDING_COSMETIC_EVENTS {
                let Some(oldest) = self.detached_events.keys().next().copied() else {
                    break;
                };
                self.detached_events.remove(&oldest);
            }
        }
    }

    pub fn drain(&mut self) -> Vec<StepOutput> {
        let mut drained = Vec::new();
        if !self.detached_events.is_empty() {
            drained.push(StepOutput {
                publications: Vec::new(),
                events: std::mem::take(&mut self.detached_events)
                    .into_values()
                    .collect(),
            });
        }
        drained.extend(self.pending.drain(..).map(|pending| StepOutput {
            publications: vec![pending.snapshot],
            events: pending.events.into_values().collect(),
        }));
        drained
    }

    #[cfg(test)]
    fn len(&self) -> usize {
        self.pending.len()
    }
}

#[cfg(test)]
mod tests {
    use crate::simulation::{
        EventId, GameplayEvent, GameplayEventKind, MatchAuthority, MatchId, StepOutput, WaveStatus,
        WaveTransitionEvent,
    };

    use super::*;

    fn snapshot(match_number: usize, sequence: u64) -> GameplaySnapshot {
        let mut snapshot = MatchAuthority::new(match_number as u64).snapshot();
        snapshot.match_id = MatchId(format!("match-{match_number}"));
        snapshot.snapshot_sequence = sequence;
        snapshot
    }

    fn event(id: u64) -> GameplayEvent {
        GameplayEvent {
            event_id: EventId(id),
            host_tick: id,
            kind: GameplayEventKind::WaveTransition(WaveTransitionEvent {
                wave: 1,
                status: WaveStatus::Active,
            }),
        }
    }

    #[test]
    fn coalesces_same_match_and_preserves_distinct_transitions() {
        let mut inbox = PresentationInbox::default();
        inbox.push(StepOutput {
            publications: vec![snapshot(1, 1), snapshot(1, 3), snapshot(1, 2)],
            events: vec![event(3), event(1), event(3), event(2)],
        });
        inbox.push(StepOutput {
            publications: vec![snapshot(2, 0)],
            events: Vec::new(),
        });

        let drained = inbox.drain();
        assert_eq!(drained.len(), 2);
        assert_eq!(drained[0].publications[0].snapshot_sequence, 3);
        assert_eq!(
            drained[0]
                .events
                .iter()
                .map(|event| event.event_id.0)
                .collect::<Vec<_>>(),
            vec![1, 2, 3]
        );
        assert_eq!(
            drained[1].publications[0].match_id,
            MatchId("match-2".into())
        );
    }

    #[test]
    fn overflow_keeps_newest_transitions_and_cosmetic_events() {
        let mut inbox = PresentationInbox::default();
        for index in 0..=MAX_PENDING_MATCH_TRANSITIONS {
            inbox.push(StepOutput {
                publications: vec![snapshot(index, 0)],
                events: (0..=MAX_PENDING_COSMETIC_EVENTS as u64)
                    .map(event)
                    .collect(),
            });
        }

        assert_eq!(inbox.len(), MAX_PENDING_MATCH_TRANSITIONS);
        let drained = inbox.drain();
        assert_eq!(
            drained[0].publications[0].match_id,
            MatchId("match-1".into())
        );
        assert_eq!(
            drained.last().unwrap().events.len(),
            MAX_PENDING_COSMETIC_EVENTS
        );
        assert_eq!(drained.last().unwrap().events[0].event_id, EventId(1));
    }

    #[test]
    fn events_without_a_snapshot_survive_an_empty_inbox() {
        let mut inbox = PresentationInbox::default();
        inbox.push(StepOutput {
            publications: Vec::new(),
            events: vec![event(2), event(1)],
        });
        let drained = inbox.drain();
        assert_eq!(drained.len(), 1);
        assert!(drained[0].publications.is_empty());
        assert_eq!(
            drained[0]
                .events
                .iter()
                .map(|event| event.event_id.0)
                .collect::<Vec<_>>(),
            vec![1, 2]
        );
    }
}
