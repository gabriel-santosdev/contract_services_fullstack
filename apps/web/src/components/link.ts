'use client';
// O Link do Next reexportado como componente de cliente: sem isto, uma página de servidor
// não consegue passá-lo ao MUI em component={Link}, porque funções não atravessam essa fronteira.
import Link from 'next/link';

export default Link;
