import VoiceAgentTrainingLab from "./VoiceAgentTrainingLab";
import AndreiCallHistory from "./AndreiCallHistory";
import AndreiScepticLive from "./AndreiScepticLive";
import TimisoaraZonesManager from "./TimisoaraZonesManager";
import AndreiUpcomingCalls from "./AndreiUpcomingCalls";
import OwnersWhatsappStatus from "./OwnersWhatsappStatus";

// Adresa veche a laboratorului separat arată același Training Lab unic
// (simulare + teste de regresie + lecții spre aprobare); panourile care nu
// țin de training rămân mai jos, nimic nu e șters.
export default function AndreiTrainingLab() {
  return (
    <div className="space-y-6">
      <VoiceAgentTrainingLab />
      <AndreiScepticLive />
      <AndreiUpcomingCalls />
      <OwnersWhatsappStatus />
      <TimisoaraZonesManager />
      <AndreiCallHistory />
    </div>
  );
}
