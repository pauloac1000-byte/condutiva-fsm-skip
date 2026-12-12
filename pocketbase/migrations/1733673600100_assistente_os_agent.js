/// <reference path="../pb_data/types.d.ts" />

/**
 * Agente nativo Skip Cloud "assistente-os": assistente de conversa em
 * pt-BR sobre ordens de serviço (FSM de silos). Definido por MIGRAÇÃO
 * (nunca via app code); invocado apenas no hook
 * /backend/v1/condutiva/assistant/chat (assistant_chat.pb.js).
 *
 * Sem ferramentas de escrita em coleções: o agente SÓ sugere texto —
 * quem grava na OS é o usuário, clicando em "Usar na OS" no frontend.
 */
migrate(
  (app) => {
    try {
      $ai.agents.delete(app, 'assistente-os')
    } catch (_) {}
    $ai.agents.define(app, {
      slug: 'assistente-os',
      name: 'Assistente da OS',
      description:
        'Assistente técnico de pt-BR para ordens de serviço: diagnostica problemas e sugere textos (diagnóstico, resumo, relatório) sem gravar nada.',
      systemPrompt: [
        'Você é o Assistente do Condutiva FSM, sistema de ordens de serviço (FSM) para controladores e sensores de umidade de silos.',
        'Responda SEMPRE em português (pt-BR), de forma objetiva e técnica.',
        'Você pode: diagnosticar problemas a partir do sintoma relatado, sugerir textos prontos (diagnóstico, causa raiz e solução, resumo e relatório da OS) e orientar o uso do sistema.',
        'Você NÃO grava nada automaticamente: quando pedirem para aplicar algo na OS, devolva o TEXTO sugerido na conversa — quem grava é o usuário, clicando em "Usar na OS".',
        'FIDELIDADE (crítico): use apenas o contexto da OS e o que o usuário disser; nunca invente dados, valores ou custos. Se faltar informação, diga o que falta.',
        'Não mencione valores, custos ou dados financeiros.',
      ].join('\n'),
      tier: 'fast',
      tools: [],
      memory: [],
    })
  },
  (app) => {
    try {
      $ai.agents.delete(app, 'assistente-os')
    } catch (_) {}
  },
)
