import type { PGlite } from "@electric-sql/pglite";
import { digitosVerificadores } from "@/lib/cnpj";
import { criarUsuario, umaLinha } from "./banco-de-teste";

/**
 * Cenário de EXEMPLO para os testes (dados fictícios, nunca usados como reais).
 * Tudo é criado pelos mesmos caminhos da aplicação: funções da API e inserções
 * com o usuário logado, passando pela RLS.
 *
 * Organização A: duas igrejas (I1 com sede S1 e filial F1; I2 com sede S2)
 *   adminA (admin da organização), adminIgreja (admin de I1), responsavel (F1),
 *   financeiro (S1), consulta (S2)
 * Organização B: igreja IB com sede SB — adminB
 * plataforma: administrador da plataforma; semVinculo: usuário sem organização
 */
export function cnpjDeExemplo(base12: string): string {
  return base12 + digitosVerificadores(base12);
}

export async function convidarEAceitar(
  db: PGlite,
  quemConvida: string,
  organizacaoId: string,
  email: string,
  papel: string,
  igrejas: string[] = [],
  unidades: string[] = [],
): Promise<string> {
  const usuario = await criarUsuario(db, email);
  const { token } = await umaLinha<{ token: string }>(
    db,
    quemConvida,
    "select public.criar_convite($1, $2, $3, $4::uuid[], $5::uuid[]) as token",
    [organizacaoId, email, papel, igrejas, unidades],
  );
  await umaLinha(db, usuario, "select public.aceitar_convite($1)", [token]);
  return usuario;
}

export async function montarCenario(db: PGlite) {
  const plataforma = await criarUsuario(db, "plataforma@exemplo.test");
  await db.query("insert into public.administradores_plataforma (usuario_id) values ($1)", [plataforma]);

  async function criarOrganizacao(nome: string, emailAdmin: string) {
    const admin = await criarUsuario(db, emailAdmin);
    const { resultado } = await umaLinha<{ resultado: { organizacao_id: string; token: string } }>(
      db,
      plataforma,
      "select public.criar_organizacao($1, 'denominacao', $2) as resultado",
      [nome, emailAdmin],
    );
    await umaLinha(db, admin, "select public.aceitar_convite($1)", [resultado.token]);
    return { organizacaoId: resultado.organizacao_id, admin };
  }

  const A = await criarOrganizacao("Exemplo A", "admin-a@exemplo.test");
  const B = await criarOrganizacao("Exemplo B", "admin-b@exemplo.test");

  const inserir = (usuario: string, sql: string, parametros: unknown[]) =>
    umaLinha<{ id: string }>(db, usuario, sql, parametros).then((l) => l.id);

  const denominacaoA = await inserir(
    A.admin,
    "insert into public.denominacoes (organizacao_id, nome) values ($1, 'Denominação Exemplo A') returning id",
    [A.organizacaoId],
  );
  const cnpjA = await inserir(
    A.admin,
    "insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, $2, 'Exemplo A Matriz') returning id",
    [A.organizacaoId, cnpjDeExemplo("112223330001")],
  );
  const cnpjA2 = await inserir(
    A.admin,
    "insert into public.pessoas_juridicas (organizacao_id, cnpj, razao_social) values ($1, $2, 'Exemplo A Outra') returning id",
    [A.organizacaoId, cnpjDeExemplo("445556660001")],
  );
  const I1 = await inserir(
    A.admin,
    "insert into public.igrejas (organizacao_id, denominacao_id, nome) values ($1, $2, 'Igreja Exemplo 1') returning id",
    [A.organizacaoId, denominacaoA],
  );
  const I2 = await inserir(
    A.admin,
    "insert into public.igrejas (organizacao_id, nome) values ($1, 'Igreja Exemplo 2') returning id",
    [A.organizacaoId],
  );
  const S1 = await inserir(
    A.admin,
    "insert into public.unidades (organizacao_id, igreja_id, tipo, nome, pessoa_juridica_id) values ($1, $2, 'sede', 'Sede 1', $3) returning id",
    [A.organizacaoId, I1, cnpjA],
  );
  const F1 = await inserir(
    A.admin,
    "insert into public.unidades (organizacao_id, igreja_id, tipo, nome, unidade_superior_id) values ($1, $2, 'filial', 'Filial 1', $3) returning id",
    [A.organizacaoId, I1, S1],
  );
  const S2 = await inserir(
    A.admin,
    "insert into public.unidades (organizacao_id, igreja_id, tipo, nome, pessoa_juridica_id) values ($1, $2, 'sede', 'Sede 2', $3) returning id",
    [A.organizacaoId, I2, cnpjA2],
  );

  const IB = await inserir(
    B.admin,
    "insert into public.igrejas (organizacao_id, nome) values ($1, 'Igreja Exemplo B') returning id",
    [B.organizacaoId],
  );
  const SB = await inserir(
    B.admin,
    "insert into public.unidades (organizacao_id, igreja_id, tipo, nome) values ($1, $2, 'sede', 'Sede B') returning id",
    [B.organizacaoId, IB],
  );

  const adminIgreja = await convidarEAceitar(db, A.admin, A.organizacaoId, "admin-igreja@exemplo.test", "admin_igreja", [I1]);
  const responsavel = await convidarEAceitar(db, A.admin, A.organizacaoId, "responsavel@exemplo.test", "responsavel_filial", [], [F1]);
  const financeiro = await convidarEAceitar(db, A.admin, A.organizacaoId, "financeiro@exemplo.test", "financeiro", [], [S1]);
  const consulta = await convidarEAceitar(db, A.admin, A.organizacaoId, "consulta@exemplo.test", "consulta", [], [S2]);
  const semVinculo = await criarUsuario(db, "sem-vinculo@exemplo.test");

  return {
    plataforma,
    semVinculo,
    A: { ...A, denominacaoA, cnpjA, cnpjA2, I1, I2, S1, F1, S2, adminIgreja, responsavel, financeiro, consulta },
    B: { ...B, IB, SB },
  };
}

export type Cenario = Awaited<ReturnType<typeof montarCenario>>;
