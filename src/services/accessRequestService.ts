/**
 * Solicitação de acesso: chama o hook de servidor que cria a conta Pendente
 * e avisa o Gestor por e-mail. Nada toca a coleção users direto do navegador
 * (regras de API continuam fechadas — só o Gestor cria contas).
 */
import pb from '@/lib/pocketbase/client'

export interface AccessRequestInput {
  nome: string
  email: string
  empresa?: string
  senha: string
}

interface AccessRequestResponse {
  ok?: boolean
  error?: string
}

function unwrap(error: unknown): Error {
  const candidate = error as { status?: number; response?: { message?: string; error?: string } }
  const message = candidate?.response?.message || candidate?.response?.error || ''
  if (message) return new Error(message)
  const status = candidate?.status
  if (status === 0) {
    return new Error('Sem conexão com a internet. Conecte-se para enviar a solicitação.')
  }
  return new Error('Não foi possível enviar a solicitação. Tente novamente em instantes.')
}

/** Envia o pedido ao servidor; sucesso = conta criada como Pendente. */
export async function solicitarAcesso(input: AccessRequestInput): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/solicitar-acesso', {
      method: 'POST',
      body: {
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        empresa: (input.empresa ?? '').trim(),
        senha: input.senha,
      },
    })) as AccessRequestResponse
    if (res && res.ok) return
    throw new Error(res?.error || 'Não foi possível enviar a solicitação.')
  } catch (error) {
    throw unwrap(error)
  }
}
