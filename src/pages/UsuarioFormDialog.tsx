import { useEffect, useState } from 'react'
import { Eye, EyeOff, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Plus, Trash2 } from 'lucide-react'

import {
  atualizarUsuario,
  criarUsuario,
  PERFIS_ACESSO,
  type UsuarioItem,
} from '@/services/usuarios'

const TIPO_OPTIONS = ['Interno', 'Parceiro'] as const

const SENHA_MIN = 8

interface FormValues {
  nome: string
  email: string
  papel: string
  senha: string
  tipo: (typeof TIPO_OPTIONS)[number]
  cidadeBase: string
  telefone: string
  nrs: { nr: string; validade: string }[]
}

const EMPTY: FormValues = {
  nome: '',
  email: '',
  papel: '',
  senha: '',
  tipo: 'Interno',
  cidadeBase: '',
  telefone: '',
  nrs: [],
}

interface UsuarioFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Usuário em edição; null = criação. */
  editing: UsuarioItem | null
  onSaved: () => void
}

export function UsuarioFormDialog({
  open,
  onOpenChange,
  editing,
  onSaved,
}: UsuarioFormDialogProps) {
  const [values, setValues] = useState<FormValues>(EMPTY)
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [senhaVisivel, setSenhaVisivel] = useState(false)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError(null)
    setSenhaVisivel(false)
    // A senha nunca é exibida: começa vazia na criação e na edição.
    if (editing) {
      setValues({
        nome: editing.nome,
        email: editing.email,
        papel: editing.papel,
        senha: '',
        tipo: editing.tipo === 'Parceiro' ? 'Parceiro' : 'Interno',
        cidadeBase: editing.cidadeBase,
        telefone: editing.telefone,
        nrs: editing.certificacoes.map((cert) => ({ ...cert })),
      })
    } else {
      setValues(EMPTY)
    }
  }, [open, editing])

  const isEditing = Boolean(editing)

  function setField<K extends keyof FormValues>(key: K, value: FormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  function setNr(index: number, patch: Partial<{ nr: string; validade: string }>) {
    setValues((prev) => ({
      ...prev,
      nrs: prev.nrs.map((cert, i) => (i === index ? { ...cert, ...patch } : cert)),
    }))
  }

  function removeNr(index: number) {
    setValues((prev) => ({ ...prev, nrs: prev.nrs.filter((_, i) => i !== index) }))
  }

  function validate(): boolean {
    const next: Partial<Record<keyof FormValues, string>> = {}
    if (!values.nome.trim()) next.nome = 'Informe o nome.'
    if (!values.email.trim()) next.email = 'Informe o e-mail.'
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim()))
      next.email = 'Informe um e-mail válido.'
    if (!values.papel) next.papel = 'Selecione o papel.'
    if (!isEditing && values.senha.length < SENHA_MIN)
      next.senha = `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`
    if (isEditing && values.senha.length > 0 && values.senha.length < SENHA_MIN)
      next.senha = `A nova senha precisa ter pelo menos ${SENHA_MIN} caracteres.`
    setErrors(next)
    return Object.keys(next).length === 0
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (!validate() || saving) return
    setSaving(true)
    setFormError(null)
    try {
      if (editing) {
        await atualizarUsuario(editing.id, {
          nome: values.nome,
          email: values.email,
          papel: values.papel,
          // Em branco = não altera a senha atual.
          ...(values.senha ? { senha: values.senha } : {}),
          tipo: values.tipo,
          cidadeBase: values.cidadeBase,
          telefone: values.telefone,
          certificacoes: values.nrs,
        })
      } else {
        await criarUsuario({
          nome: values.nome,
          email: values.email,
          papel: values.papel,
          senha: values.senha,
          tipo: values.tipo,
          cidadeBase: values.cidadeBase,
          telefone: values.telefone,
          certificacoes: values.nrs,
        })
      }
      onSaved()
      onOpenChange(false)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? `Editar ${editing.nome}` : 'Novo usuário'}</DialogTitle>
          <DialogDescription>
            {editing
              ? 'Altera os dados e o papel. A senha só muda se você digitar uma nova (mínimo 8 caracteres).'
              : 'Cria o cadastro e o acesso. Defina a senha aqui (mínimo 8 caracteres) e informe-a ao usuário — nenhum e-mail é enviado.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="usuario-nome">
              Nome <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="usuario-nome"
              value={values.nome}
              onChange={(e) => setField('nome', e.target.value)}
              autoComplete="off"
              required
              aria-invalid={Boolean(errors.nome)}
            />
            {errors.nome && <p className="text-sm text-destructive">{errors.nome}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="usuario-email">
              E-mail de acesso <span aria-hidden="true">*</span>
            </Label>
            <Input
              id="usuario-email"
              type="email"
              value={values.email}
              onChange={(e) => setField('email', e.target.value)}
              autoComplete="off"
              spellCheck={false}
              required
              aria-invalid={Boolean(errors.email)}
            />
            <p className="text-xs text-muted-foreground">
              É com este e-mail que a pessoa entra no sistema.
            </p>
            {errors.email && <p className="text-sm text-destructive">{errors.email}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="usuario-papel">
                Papel <span aria-hidden="true">*</span>
              </Label>
              <Select value={values.papel} onValueChange={(value) => setField('papel', value)}>
                <SelectTrigger
                  id="usuario-papel"
                  ref={undefined}
                  aria-invalid={Boolean(errors.papel)}
                >
                  <SelectValue placeholder="Selecione…" />
                </SelectTrigger>
                <SelectContent>
                  {PERFIS_ACESSO.map((option) => (
                    <SelectItem key={option.valor} value={option.valor}>
                      {option.rotulo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.papel && <p className="text-sm text-destructive">{errors.papel}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usuario-tipo">Tipo</Label>
              <Select
                value={values.tipo}
                onValueChange={(value) => setField('tipo', value as FormValues['tipo'])}
              >
                <SelectTrigger id="usuario-tipo">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TIPO_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="usuario-senha">
              {isEditing ? (
                'Nova senha (opcional)'
              ) : (
                <>
                  Senha <span aria-hidden="true">*</span>
                </>
              )}
            </Label>
            <div className="relative">
              <Input
                id="usuario-senha"
                type={senhaVisivel ? 'text' : 'password'}
                value={values.senha}
                onChange={(e) => setField('senha', e.target.value)}
                autoComplete="new-password"
                required={!isEditing}
                aria-invalid={Boolean(errors.senha)}
                className="pr-10"
                placeholder={isEditing ? 'Deixe em branco para manter a senha atual' : ''}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-0 top-0"
                aria-label={senhaVisivel ? 'Ocultar senha' : 'Mostrar senha'}
                aria-pressed={senhaVisivel}
                onClick={() => setSenhaVisivel((v) => !v)}
              >
                {senhaVisivel ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {isEditing
                ? 'Em branco mantém a senha atual. Nenhuma senha salva é exibida na tela.'
                : 'Mínimo de 8 caracteres. Definida por você — nenhum e-mail é enviado.'}
            </p>
            {errors.senha && <p className="text-sm text-destructive">{errors.senha}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="usuario-cidade">Cidade-base</Label>
              <Input
                id="usuario-cidade"
                value={values.cidadeBase}
                onChange={(e) => setField('cidadeBase', e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="usuario-telefone">Telefone</Label>
              <Input
                id="usuario-telefone"
                type="tel"
                value={values.telefone}
                onChange={(e) => setField('telefone', e.target.value)}
                autoComplete="off"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label>NRs / certificações com validade</Label>
            {values.nrs.length === 0 && (
              <p className="text-sm text-muted-foreground">Nenhuma NR registrada.</p>
            )}
            {values.nrs.map((cert, index) => (
              <div key={index} className="flex items-end gap-2">
                <div className="w-32 space-y-1">
                  <Label htmlFor={`usuario-nr-${index}`} className="text-xs text-muted-foreground">
                    NR
                  </Label>
                  <Input
                    id={`usuario-nr-${index}`}
                    value={cert.nr}
                    onChange={(e) => setNr(index, { nr: e.target.value })}
                    placeholder="NR-12"
                    autoComplete="off"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label
                    htmlFor={`usuario-nr-validade-${index}`}
                    className="text-xs text-muted-foreground"
                  >
                    Validade
                  </Label>
                  <Input
                    id={`usuario-nr-validade-${index}`}
                    type="date"
                    value={cert.validade}
                    onChange={(e) => setNr(index, { validade: e.target.value })}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => removeNr(index)}
                  aria-label={`Remover NR ${cert.nr || index + 1}`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setField('nrs', [...values.nrs, { nr: '', validade: '' }])}
            >
              <Plus className="size-4" aria-hidden="true" />
              Adicionar NR
            </Button>
          </div>

          {formError && (
            <p className="text-sm font-medium text-destructive" role="alert">
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {isEditing ? 'Salvar' : 'Criar usuário'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
