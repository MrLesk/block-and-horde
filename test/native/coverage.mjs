// Network-only clients have no simulated world. Count their own input
// confirmations on the same ordered frames as an ordinary guest.
export function watchTransport(peer, sampleDuePeers) {
  const { room, inputs } = peer;
  const packet = room.cb.packet;
  const send = room.send;
  let activeSteps = 0;
  room.send = function (id, message) {
    if (message.type === "input") inputs.submit(message.command.sample, performance.now());
    return send.call(this, id, message);
  };
  room.cb.packet = (id, message) => {
    if (message.type === "step" && message.ack !== undefined) {
      activeSteps++;
      inputs.acknowledge(message.ack, performance.now());
    }
    packet(id, message);
    if (message.type === "step") sampleDuePeers();
  };
  return () => ({ ...inputs.read(), activeSteps });
}

// Receiving the whole match and shooting once are both possible with a
// nearly idle sender. Also reject a sender that only catches up in bursts.
export function transportIssues(row) {
  const { frames, samples, activeSteps, acks, id } = row;
  if (
    ![frames, samples, activeSteps, acks].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    activeSteps > frames ||
    acks > samples ||
    acks > activeSteps
  )
    return { invalid: "Invalid control counts for player " + id };
  const issues = {};
  if (!frames || Math.abs(samples - frames) > frames * 0.05)
    issues.rate = "Player " + id + " sent " + samples + " controls in " + frames + " steps";
  if (activeSteps < frames * 0.95)
    issues.active =
      "Player " + id + " had active controls in only " + activeSteps + " of " + frames + " steps";
  if (acks < samples * 0.9)
    issues.replies =
      "Player " + id + " received only " + acks + " distinct replies for " + samples + " controls";
  return issues;
}

export function checkTransport(row) {
  return Object.values(transportIssues(row))[0];
}
