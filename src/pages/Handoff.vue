<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import {
  holeLabelOf,
  purposeForRun,
  purposeLabel,
  rationaleText,
  relocationOf,
  relocationText,
  shiftDecisions,
} from '../core/decision'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import ResultPanel from '../components/ResultPanel.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()
const selected = ref('')
const note = ref('')
const error = ref('')
const run = computed(() => app.state.runs.find(row => row.id === selected.value) ?? app.state.runs[0])
const signed = computed(() => app.state.handoffs.find(item => item.runId === run.value?.id))
const decisions = computed(() => shiftDecisions(app.state.runs, app.state.handoffs))
const currentDecision = computed(() => decisions.value.find(item => item.runIds.includes(run.value?.id ?? '')))
const currentPurpose = computed(() => {
  if (!run.value) return undefined
  if (signed.value?.purpose) return signed.value.purpose
  const decision = currentDecision.value
  if (decision?.bothSigned) return purposeForRun(run.value.id, [decision])
  return undefined
})
const currentHole = computed(() => (run.value ? holeLabelOf(run.value.id, decisions.value) : ''))
const currentRelocation = computed(() => (run.value ? relocationOf(run.value) : undefined))
const shiftReady = computed(() => currentDecision.value?.bothSigned ?? false)
const winnerHole = computed(() =>
  currentDecision.value ? holeLabelOf(currentDecision.value.winnerId, [currentDecision.value]) : '甲孔')
const decisionWinner = computed(() => currentDecision.value?.winner ?? { x: 0, y: 0, lean: 0, move: 0, holeBandX: 0, limit: 0 })

function choose(id: string) {
  selected.value = id
  note.value = ''
  error.value = ''
}

function submit() {
  if (!run.value) return
  error.value = workspace.sign(run.value.id, note.value)
}

function download() {
  if (!run.value || !signed.value) return
  exportHandoff(run.value, signed.value, currentDecision.value)
}

const purposeTone = (purpose: string | undefined) => purpose === 'adopt' ? 'good' : purpose === 'retain' ? 'warn' : 'neutral'
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]" hint="检查输入快照和演算结论，签发并导出交接凭证。" />
    <div v-if="run" class="work-grid">
      <div class="result-stack">
        <section v-if="currentDecision" class="panel shift-verdict" data-testid="shift-verdict">
          <div class="actions">
            <h2>本班开孔结论</h2>
            <StatusPill :tone="shiftReady ? 'good' : 'warn'">{{ shiftReady ? '两份已签齐' : '单未签齐，禁止开孔' }}</StatusPill>
          </div>
          <p class="verdict-rule">
            同枚样章仅钻一个孔。两枚合格针位均未超过放宽后的倾角上限，按夹具挪动最小优先，距离相同再比倾角。
          </p>
          <ul class="verdict-list">
            <li v-for="entry in currentDecision.holeOrder" :key="entry.runId"
                :class="{ 'is-adopt': entry.runId === currentDecision.winnerId }"
                :data-testid="entry.runId === currentDecision.winnerId ? 'verdict-adopt' : 'verdict-retain'">
              <strong>{{ entry.holeLabel }} · {{ purposeLabel(entry.runId === currentDecision.winnerId ? 'adopt' : 'retain') }}</strong>
              <small v-if="entry.runId === currentDecision.winnerId">本班按此针位开孔（移针 {{ decisionWinner.move }} mm · 倾角 {{ decisionWinner.lean }}°）</small>
              <small v-else>留样，不钻孔</small>
            </li>
          </ul>
          <p class="verdict-drill" data-testid="drill-position">
            本班钻孔针位（{{ winnerHole }}）：{{ relocationText(currentDecision.winner) }}
          </p>
          <p v-if="!shiftReady" class="feedback" role="alert">
            两份定位单签齐前，任何一份都不能用来开孔；签齐后一份标「本班采用」、一份标「留样」。
          </p>
          <p v-else class="signed-note">{{ rationaleText(currentDecision, 'adopt') }}</p>
        </section>

        <section class="panel"><h2>演算历史</h2><div class="run-list">
          <button v-for="row in app.state.runs" :key="row.id" class="run-choice" :aria-pressed="run.id === row.id" @click="choose(row.id)">
            <span class="run-choice-head">
              <strong>{{ row.scenario }}</strong>
              <StatusPill v-if="app.state.handoffs.find(h => h.runId === row.id)?.purpose"
                :tone="purposeTone(app.state.handoffs.find(h => h.runId === row.id)?.purpose)" data-testid="run-purpose">
                {{ (holeLabelOf(row.id, decisions) ? holeLabelOf(row.id, decisions) + ' · ' : '') + purposeLabel(app.state.handoffs.find(h => h.runId === row.id)?.purpose) }}
              </StatusPill>
            </span>
            <small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
          </button>
        </div></section>

        <section class="panel">
          <div class="actions">
            <h2>交接凭证</h2>
            <StatusPill :tone="signed ? 'good' : 'neutral'">{{ signed ? '已签发' : '待签发' }}</StatusPill>
            <StatusPill v-if="signed && currentPurpose" :tone="purposeTone(currentPurpose)" data-testid="cert-purpose">
              {{ (currentHole ? currentHole + ' · ' : '') + purposeLabel(currentPurpose) }}
            </StatusPill>
          </div>
          <p v-if="currentRelocation" class="pin-line">本单针位：{{ relocationText(currentRelocation) }}</p>
          <p v-if="signed" class="signed-note">{{ signed.note }}<br /><small>{{ rowTime(signed.at) }}</small></p>
          <label v-else class="field"><span>交接说明</span><textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'" /></label>
          <p v-if="currentDecision && !shiftReady" class="feedback" role="alert">同枚样章的两份定位单尚未签齐，本单暂不能用于开孔。</p>
          <div class="actions action-row">
            <AppButton v-if="!signed" primary :disabled="app.state.role !== 'reviewer'" @click="submit">{{ meta.handoff }}</AppButton>
            <AppButton :disabled="!signed || app.state.role === 'reader'" @click="download">导出凭证</AppButton>
          </div>
          <p v-if="error" class="feedback" role="alert">{{ error }}</p>
          <p v-if="!signed && app.state.role !== 'reviewer'">请切换到复核员签发。</p>
        </section>
      </div>
      <ResultPanel :result="run.result" />
    </div>
    <section v-else class="empty">暂无结果。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></section>
  </main>
</template>
