'use client';
import React from 'react';
import {Info} from 'lucide-react';
// Collapsed explanation: long rule text stays one click away instead of filling the page.
export function Hint({children,label='说明'}:any){return <details className="hint"><summary><Info size={13}/>{label}</summary><div>{children}</div></details>;}
